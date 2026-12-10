# SPDX-License-Identifier: GPL-3.0-or-later
"""
Parametric Compiler: Recorded Blender 5.3 Event Ledger + Live Scene State -> Native .solidarc CAD Document.

Compiles every recorded modeling operation (primitives, smart-bootstrapped existing meshes,
Edit Mode extrudes, bevels/chamfers/fillets, insets, offsets, spins/revolves, bridges/lofts,
bisects, destructive booleans, face tweaks/rotations/scales, object transforms, duplicates,
applied modifiers, AND live non-destructive modifiers + Blender 5.3 edge bevel weights)
into:
  1. <stem>.solidarc       — Native SolidArc parametric B-Rep feature tree (decoder-validated)
  2. <stem>.solidarc.py    — Readable Python CAD replay builder script
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Sequence, Tuple

from .geometry_math import (
    AffineMap3D,
    Frame3D,
    Vec2,
    Vec3,
    clean_polygon_2d,
    fit_axis_aligned_rect_2d,
    fit_circle_2d,
    v3_add,
    v3_dot,
    v3_len,
    v3_norm,
    v3_scale,
    v3_sub,
)
from .shape_recognizer import recognize_analytic_cad_shape
from .solidarc_writer import (
    BEVEL_LIMIT_ANGLE,
    BEVEL_LIMIT_EDGE_GROUP,
    BLEND_CHAMFER,
    BLEND_FILLET,
    COMB_DIFFERENCE,
    COMB_INTERSECTION,
    COMB_SEPARATE,
    COMB_UNION,
    FACE_DELETE,
    FACE_EXTRUDE,
    FACE_HEAL,
    FACE_HOLLOW,
    FACE_INSET,
    FACE_OFFSET,
    FACE_OFFSET_BODY,
    FACE_RESHAPE,
    FACE_ROTATE,
    FACE_SCALE,
    FACE_THICKEN,
    FACE_TWEAK,
    REF_EDGE,
    REF_FACE,
    REF_VERTEX,
    ReferenceSpec,
    SolidArcDocumentWriter,
    toml_real,
    validate_solidarc_toml,
)


def _dict_to_frame(d: Dict[str, Any]) -> Frame3D:
    if isinstance(d, Frame3D):
        return d
    return Frame3D.from_origin_normal(
        origin=tuple(d.get("origin", (0.0, 0.0, 0.0))),  # type: ignore[arg-type]
        normal=tuple(d.get("z_axis", (0.0, 0.0, 1.0))),  # type: ignore[arg-type]
        x_hint=tuple(d.get("x_axis", (1.0, 0.0, 0.0))),  # type: ignore[arg-type]
    )


def _dict_to_affine(d: Dict[str, Any]) -> AffineMap3D:
    if isinstance(d, AffineMap3D):
        return d
    return AffineMap3D(
        col_x=tuple(d.get("col_x", (1.0, 0.0, 0.0))),  # type: ignore[arg-type]
        col_y=tuple(d.get("col_y", (0.0, 1.0, 0.0))),  # type: ignore[arg-type]
        col_z=tuple(d.get("col_z", (0.0, 0.0, 1.0))),  # type: ignore[arg-type]
        shift=tuple(d.get("shift", (0.0, 0.0, 0.0))),  # type: ignore[arg-type]
    )


def _dict_to_ref(r: Dict[str, Any], default_kind: int = REF_EDGE) -> ReferenceSpec:
    return ReferenceSpec(
        kind=int(r.get("kind", default_kind)),
        name=str(r.get("name", "Blender.Ref")),
        captured=True,
        position=tuple(r.get("position", (0.0, 0.0, 0.0))),   # type: ignore[arg-type]
        direction=tuple(r.get("direction", (1.0, 0.0, 0.0))),  # type: ignore[arg-type]
        category=str(r.get("category", "Line" if default_kind == REF_EDGE else "Plane")),
        size=max(float(r.get("size", 0.05)), 1.0e-5),
    )


def _author_2d_profile_into_sketch(
    doc: SolidArcDocumentWriter,
    sk_step: Any,
    prefix: str,
    outer_loop: Sequence[Vec2],
    inner_loops: Sequence[Sequence[Vec2]] = (),
    circle_min_verts: int = 14,
) -> bool:
    """
    Populates sk_step.sketch with the cleanest analytic CAD representation of (outer_loop, inner_loops):
      - Parametric Circle / Annular Tube when circular
      - Parametric H/V Constrained Rectangle when axis-aligned rectangular without holes
      - Clean CCW outer polygon + CW/analytic-circle inner hole loops otherwise.
    """
    sk = sk_step.sketch
    if len(outer_loop) < 3:
        return False

    circ_outer = fit_circle_2d(outer_loop, min_vertices=circle_min_verts)
    if circ_outer is not None and len(inner_loops) <= 1:
        p_rad = doc.add_parameter(f"{prefix}.Radius", circ_outer.radius, description=f"{prefix} outer radius")
        bore_param = None
        if len(inner_loops) == 1:
            circ_in = fit_circle_2d(inner_loops[0], min_vertices=max(8, circle_min_verts - 4))
            if circ_in is not None:
                bore_param = doc.add_parameter(f"{prefix}.BoreRadius", circ_in.radius, description=f"{prefix} inner bore")
                sk.add_parametric_circle(p_rad, center=circ_outer.center, inner_radius=bore_param)
                return True
        if len(inner_loops) == 0:
            sk.add_parametric_circle(p_rad, center=circ_outer.center)
            return True

    rect = fit_axis_aligned_rect_2d(outer_loop)
    if rect is not None and len(inner_loops) == 0:
        cxy, w, d = rect
        p_w = doc.add_parameter(f"{prefix}.Width", w, description=f"{prefix} width")
        p_d = doc.add_parameter(f"{prefix}.Depth", d, description=f"{prefix} depth")
        sk.add_parametric_rectangle(p_w, p_d, center=cxy)
        return True

    ok = sk.add_pinned_polygon_loop(outer_loop, ccw=True)
    if not ok:
        return False

    for hi, hole in enumerate(inner_loops):
        h_circ = fit_circle_2d(hole, min_vertices=max(8, circle_min_verts - 4))
        if h_circ is not None:
            hp = doc.add_parameter(f"{prefix}.Hole{hi + 1}_Radius", h_circ.radius, description=f"{prefix} hole radius")
            sk.add_parametric_circle(hp, center=h_circ.center)
        else:
            sk.add_pinned_polygon_loop(hole, ccw=False)
    return True


def _emit_shape_descriptor(
    doc: SolidArcDocumentWriter,
    shape: Dict[str, Any],
    caption: str,
    combination: int = COMB_SEPARATE,
    target_body: str = "",
) -> Tuple[Optional[str], Optional[str]]:
    """
    Emits a shape descriptor (from shape_recognizer or primitive creation event) into SolidArcDocumentWriter.
    Returns (body_key, pending_sheet_sketch_label).
    """
    kind = str(shape.get("kind", "BOX"))
    prefix = doc.sanitize_param_name(caption or "Part")

    if kind == "BOX":
        frame = _dict_to_frame(shape.get("frame", Frame3D()))
        w = max(float(shape.get("width", 1.0)), 1.0e-4)
        d = max(float(shape.get("depth", 1.0)), 1.0e-4)
        h = float(shape.get("height", 1.0))
        if abs(h) < 1.0e-5:
            h = 1.0e-3
        p_w = doc.add_parameter(f"{prefix}.Width", w, description=f"{caption} X width")
        p_d = doc.add_parameter(f"{prefix}.Depth", d, description=f"{caption} Y depth")
        p_h = doc.add_parameter(f"{prefix}.Height", h, description=f"{caption} Z height")
        sk = doc.add_sketch(frame, caption=f"{caption}.Profile")
        sk.sketch.add_parametric_rectangle(p_w, p_d, center=(0.0, 0.0))
        body = doc.add_extrude(sk.label, p_h, caption=caption, combination=combination, target=target_body)
        return (body, None)

    if kind == "CYLINDER":
        frame = _dict_to_frame(shape.get("frame", Frame3D()))
        r = max(float(shape.get("radius", 0.5)), 1.0e-4)
        h = float(shape.get("height", 1.0))
        if abs(h) < 1.0e-5:
            h = 1.0e-3
        bore = shape.get("inner_radius")
        p_r = doc.add_parameter(f"{prefix}.Radius", r, description=f"{caption} radius")
        p_h = doc.add_parameter(f"{prefix}.Height", h, description=f"{caption} height")
        p_bore = (
            doc.add_parameter(f"{prefix}.Bore", float(bore), description=f"{caption} inner radius")
            if bore is not None and float(bore) > 1.0e-5
            else None
        )
        sk = doc.add_sketch(frame, caption=f"{caption}.Profile")
        sk.sketch.add_parametric_circle(p_r, center=(0.0, 0.0), inner_radius=p_bore)
        body = doc.add_extrude(sk.label, p_h, caption=caption, combination=combination, target=target_body)
        return (body, None)

    if kind == "PRISM":
        frame = _dict_to_frame(shape.get("frame", Frame3D()))
        r = max(float(shape.get("radius", 0.5)), 1.0e-4)
        sides = max(3, int(shape.get("sides", 6)))
        h = float(shape.get("height", 1.0))
        if abs(h) < 1.0e-5:
            h = 1.0e-3
        p_h = doc.add_parameter(f"{prefix}.Height", h, description=f"{caption} prism height")
        pts = [
            (r * math.cos(2.0 * math.pi * i / sides), r * math.sin(2.0 * math.pi * i / sides))
            for i in range(sides)
        ]
        sk = doc.add_sketch(frame, caption=f"{caption}.Polygon{sides}")
        sk.sketch.add_pinned_polygon_loop(pts, ccw=True)
        body = doc.add_extrude(sk.label, p_h, caption=caption, combination=combination, target=target_body)
        return (body, None)

    if kind == "SPHERE":
        center: Vec3 = tuple(shape.get("center", (0.0, 0.0, 0.0)))  # type: ignore[assignment]
        r = max(float(shape.get("radius", 0.5)), 1.0e-4)
        p_r = doc.add_parameter(f"{prefix}.Radius", r, description=f"{caption} sphere radius")
        rev_frame = Frame3D.revolve_sketch_frame(center, (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
        sk = doc.add_sketch(rev_frame, caption=f"{caption}.Meridian")
        axis_id = sk.sketch.add_sphere_half_profile(p_r)
        body = doc.add_revolve(sk.label, axis_id, caption=caption, combination=combination, target=target_body)
        return (body, None)

    if kind == "CONE":
        base_frame = _dict_to_frame(shape.get("frame", Frame3D()))
        r1 = max(float(shape.get("radius1", 0.5)), 0.0)
        r2 = max(float(shape.get("radius2", 0.0)), 0.0)
        h = max(abs(float(shape.get("height", 1.0))), 1.0e-4)
        if r1 <= 1.0e-5 and r2 <= 1.0e-5:
            r1 = 0.25
        rev_frame = Frame3D.revolve_sketch_frame(base_frame.origin, base_frame.z_axis, base_frame.x_axis)
        sk = doc.add_sketch(rev_frame, caption=f"{caption}.ConeProfile")
        ax0 = sk.sketch.pin_point((0.0, 0.0), "BaseCentre")
        ax1 = sk.sketch.pin_point((0.0, h), "TopCentre")
        if r2 <= 1.0e-5:
            p_outer = sk.sketch.pin_point((r1, 0.0), "BaseRim")
            c_ax = sk.sketch.add_line(ax1, ax0)
            sk.sketch.add_line(ax0, p_outer)
            sk.sketch.add_line(p_outer, ax1)
            axis_id = sk.sketch.identifier_of(c_ax)
        elif r1 <= 1.0e-5:
            p_top = sk.sketch.pin_point((r2, h), "TopRim")
            c_ax = sk.sketch.add_line(ax1, ax0)
            sk.sketch.add_line(ax0, p_top)
            sk.sketch.add_line(p_top, ax1)
            axis_id = sk.sketch.identifier_of(c_ax)
        else:
            p_b = sk.sketch.pin_point((r1, 0.0), "BaseRim")
            p_t = sk.sketch.pin_point((r2, h), "TopRim")
            c_ax = sk.sketch.add_line(ax1, ax0)
            sk.sketch.add_line(ax0, p_b)
            sk.sketch.add_line(p_b, p_t)
            sk.sketch.add_line(p_t, ax1)
            axis_id = sk.sketch.identifier_of(c_ax)
        body = doc.add_revolve(sk.label, axis_id, caption=caption, combination=combination, target=target_body)
        return (body, None)

    if kind == "TORUS":
        center = tuple(shape.get("center", (0.0, 0.0, 0.0)))  # type: ignore[assignment]
        axis = tuple(shape.get("axis", (0.0, 0.0, 1.0)))      # type: ignore[assignment]
        r_maj = max(float(shape.get("major_radius", 0.75)), 1.0e-3)
        r_min = min(max(float(shape.get("minor_radius", 0.20)), 1.0e-4), r_maj * 0.95)
        p_maj = doc.add_parameter(f"{prefix}.MajorRadius", r_maj, description=f"{caption} major radius")
        p_min = doc.add_parameter(f"{prefix}.MinorRadius", r_min, description=f"{caption} minor radius")
        rev_frame = Frame3D.revolve_sketch_frame(center, axis)
        sk = doc.add_sketch(rev_frame, caption=f"{caption}.TorusSection")
        axis_id = sk.sketch.add_torus_profile(p_maj, p_min)
        body = doc.add_revolve(sk.label, axis_id, caption=caption, combination=combination, target=target_body)
        return (body, None)

    if kind == "EXTRUDED_PROFILE":
        frame = _dict_to_frame(shape.get("frame", Frame3D()))
        outer = shape.get("outer_loop", [])
        holes = shape.get("inner_loops", [])
        h = float(shape.get("height", 0.2))
        if abs(h) < 1.0e-5:
            h = 1.0e-3
        sk = doc.add_sketch(frame, caption=f"{caption}.Section")
        if not _author_2d_profile_into_sketch(doc, sk, prefix, outer, holes):
            sk.sketch.add_parametric_rectangle(0.5, 0.5)
        p_h = doc.add_parameter(f"{prefix}.Extrude", h, description=f"{caption} extrusion height")
        body = doc.add_extrude(sk.label, p_h, caption=caption, combination=combination, target=target_body)
        return (body, None)

    if kind == "TAPERED_LOFT":
        frame = _dict_to_frame(shape.get("frame", Frame3D()))
        bot_loop = shape.get("bottom_loop", [])
        top_loop = shape.get("top_loop", [])
        h = max(float(shape.get("height", 0.5)), 1.0e-4)
        sk1 = doc.add_sketch(frame, caption=f"{caption}.BaseSection", elevation=0.0)
        if not sk1.sketch.add_pinned_polygon_loop(bot_loop, ccw=True):
            sk1.sketch.add_parametric_rectangle(0.5, 0.5)
        p_h = doc.add_parameter(f"{prefix}.Height", h, description=f"{caption} loft height")
        sk2 = doc.add_sketch(frame, caption=f"{caption}.TopSection", elevation=p_h)
        if not sk2.sketch.add_pinned_polygon_loop(top_loop, ccw=True):
            sk2.sketch.add_parametric_rectangle(0.3, 0.3)
        body = doc.add_loft([sk1.label, sk2.label], caption=caption, closed=True, combination=combination, target=target_body)
        return (body, None)

    if kind == "PLANAR_SHEET":
        frame = _dict_to_frame(shape.get("frame", Frame3D()))
        outer = shape.get("outer_loop", [])
        holes = shape.get("inner_loops", [])
        sk = doc.add_sketch(frame, caption=f"{caption}.Sketch")
        if not _author_2d_profile_into_sketch(doc, sk, prefix, outer, holes):
            sk.sketch.add_parametric_rectangle(1.0, 1.0)
        return (None, sk.label)

    # Default fallback box
    sk = doc.add_sketch(Frame3D(), caption=f"{caption}.Fallback")
    sk.sketch.add_parametric_rectangle(0.5, 0.5)
    body = doc.add_extrude(sk.label, 0.5, caption=caption, combination=combination, target=target_body)
    return (body, None)


# ---------------------------------------------------------------------------
# Main Ledger + Scene State Compiler
# ---------------------------------------------------------------------------

def compile_session_to_solidarc(
    title: str,
    events: Sequence[Dict[str, Any]],
    scene_objects: Dict[str, Dict[str, Any]],
    scene_modifiers: Dict[str, List[Dict[str, Any]]],
    include_undone_events: bool = False,
) -> Tuple[str, str, Dict[str, Any]]:
    """
    Compiles the recorded Blender 5.3 modeling session into:
      - solidarc_toml: str (100% validated .solidarc document)
      - python_builder: str (standalone Python SolidArc builder script)
      - diagnostics: dict (counts, validation status, warnings)
    """
    doc = SolidArcDocumentWriter(
        title=title or "BlenderCADPart",
        description=f"Recorded from Blender 5.3 ({len(events)} total logged actions)",
    )

    uid_to_body: Dict[str, str] = {}
    uid_to_sheet_sketch: Dict[str, str] = {}
    uid_to_curve: Dict[str, str] = {}
    uid_to_name: Dict[str, str] = {}
    uid_last_matrix: Dict[str, AffineMap3D] = {}

    def ensure_uid_bootstrapped(uid: str, fallback_snap: Optional[Dict[str, Any]] = None) -> Optional[str]:
        if uid in uid_to_body and uid_to_body[uid] in doc.active_bodies:
            return uid_to_body[uid]
        snap = fallback_snap or scene_objects.get(uid)
        if not snap:
            return None
        name = str(snap.get("name", uid))
        uid_to_name[uid] = name
        if snap.get("type") == "CURVE":
            splines = snap.get("splines", [])
            if splines:
                sp0 = splines[0]
                clbl = doc.add_space_curve(sp0["points"], caption=name, closed=bool(sp0.get("closed", False)))
                uid_to_curve[uid] = clbl
                bdepth = float(snap.get("bevel_depth", 0.0))
                if bdepth > 1.0e-5:
                    p_rad = doc.add_parameter(f"{name}.PipeRadius", bdepth, description=f"{name} pipe radius")
                    body = doc.add_pipe(clbl, p_rad, caption=name)
                    uid_to_body[uid] = body
                    return body
            return None

        verts = snap.get("verts_world", [])
        faces = snap.get("faces", [])
        shape = recognize_analytic_cad_shape(verts, faces)
        body, sheet_sk = _emit_shape_descriptor(doc, shape, caption=name)
        if body:
            uid_to_body[uid] = body
        if sheet_sk:
            uid_to_sheet_sketch[uid] = sheet_sk
        if "matrix" in snap:
            uid_last_matrix[uid] = _dict_to_affine(snap["matrix"])
        return body

    # Filter active events (unless user explicitly requested replaying undone branches too)
    usable_events = [
        ev for ev in events
        if include_undone_events or ev.get("active", True)
    ]

    for ev in usable_events:
        etype = str(ev.get("event_type", ""))
        uid = str(ev.get("object_uid", ""))
        obj_name = str(ev.get("object_name", uid or "Part"))
        if uid and obj_name:
            uid_to_name[uid] = obj_name

        # 1. Primitive / Shape Creation (Object Mode or Edit Mode)
        if etype in ("CREATE_PRIMITIVE", "BOOTSTRAP_OBJECT"):
            shape = ev.get("shape")
            if not shape and ev.get("post_mesh"):
                pm = ev["post_mesh"]
                shape = recognize_analytic_cad_shape(pm.get("verts_world", []), pm.get("faces", []))
            if shape:
                in_edit = bool(ev.get("in_edit_mode", False))
                existing_body = uid_to_body.get(uid, "")
                comb = COMB_UNION if (in_edit and existing_body in doc.active_bodies) else COMB_SEPARATE
                body, sheet_sk = _emit_shape_descriptor(
                    doc,
                    shape,
                    caption=obj_name,
                    combination=comb,
                    target_body=existing_body if comb == COMB_UNION else "",
                )
                if body:
                    uid_to_body[uid] = body
                if sheet_sk:
                    uid_to_sheet_sketch[uid] = sheet_sk
                if ev.get("matrix"):
                    uid_last_matrix[uid] = _dict_to_affine(ev["matrix"])

        elif etype == "CREATE_CURVE":
            pts = ev.get("points", [])
            if len(pts) >= 2:
                clbl = doc.add_space_curve(
                    pts,
                    caption=obj_name,
                    closed=bool(ev.get("closed", False)),
                )
                uid_to_curve[uid] = clbl
                pipe_r = float(ev.get("bevel_depth", 0.0))
                if pipe_r > 1.0e-5:
                    p_r = doc.add_parameter(f"{obj_name}.PipeRadius", pipe_r, description=f"{obj_name} pipe radius")
                    uid_to_body[uid] = doc.add_pipe(clbl, p_r, caption=obj_name)

        # 2. Edit Mode: Extrude (2D Sheet -> Solid, Outward Boss, or Inward Manifold Pocket!)
        elif etype == "EDIT_EXTRUDE":
            dist = float(ev.get("distance", 0.0))
            delta: Vec3 = tuple(ev.get("delta_world", (0.0, 0.0, dist)))  # type: ignore[assignment]
            regions = ev.get("selected_regions", [])
            face_refs = [_dict_to_ref(r, REF_FACE) for r in ev.get("selected_faces", [])]

            # Case 2A: Extruding a 2D Planar Sheet into its first 3D Solid Body!
            if uid in uid_to_sheet_sketch and uid not in uid_to_body:
                sk_lbl = uid_to_sheet_sketch.pop(uid)
                ext_val = dist if abs(dist) > 1.0e-5 else (v3_len(delta) if v3_len(delta) > 1.0e-5 else 0.2)
                p_ext = doc.add_parameter(f"{obj_name}.Extrude", ext_val, description=f"{obj_name} extrude depth")
                uid_to_body[uid] = doc.add_extrude(sk_lbl, p_ext, caption=f"{obj_name}.Extrude")
                continue

            body_key = ensure_uid_bootstrapped(uid, ev.get("pre_mesh"))
            if not body_key:
                continue

            # Case 2B: Region Sketch + Extrude (Union for +dist, Difference w/ slight lead-in for -dist!)
            if regions:
                for ri, reg in enumerate(regions):
                    r_frame = _dict_to_frame(reg["frame"])
                    reg_dist = dist
                    if abs(reg_dist) <= 1.0e-6 and v3_len(delta) > 1.0e-6:
                        reg_dist = v3_dot(delta, r_frame.z_axis)
                    if abs(reg_dist) <= 1.0e-6:
                        continue

                    tag = f"{obj_name}.Extrude{len(doc.steps) + 1}"
                    if reg_dist > 0.0:
                        # Start slightly inside (-1e-4) to guarantee clean watertight Boolean Union without coplanar graze
                        sk_frame = r_frame.shifted(v3_scale(r_frame.z_axis, -1.0e-4))
                        sk = doc.add_sketch(sk_frame, caption=f"{tag}.Profile")
                        if _author_2d_profile_into_sketch(
                            doc, sk, tag, reg.get("outer_loop", []), reg.get("inner_loops", [])
                        ):
                            p_d = doc.add_parameter(
                                f"{tag}.Depth",
                                reg_dist + 1.0e-4,
                                description=f"{obj_name} boss extrusion",
                            )
                            uid_to_body[uid] = doc.add_extrude(
                                sk.label, p_d, caption=tag, combination=COMB_UNION, target=body_key
                            )
                    else:
                        # Extrude inward (pocket / through-cut): start +1e-4 outside the face so the top cap opens cleanly!
                        lead = 2.0e-4
                        sk_frame = r_frame.shifted(v3_scale(r_frame.z_axis, lead))
                        sk = doc.add_sketch(sk_frame, caption=f"{tag}.CutProfile")
                        if _author_2d_profile_into_sketch(
                            doc, sk, tag, reg.get("outer_loop", []), reg.get("inner_loops", [])
                        ):
                            p_d = doc.add_parameter(
                                f"{tag}.CutDepth",
                                reg_dist - lead,
                                description=f"{obj_name} pocket cut extrusion",
                            )
                            uid_to_body[uid] = doc.add_extrude(
                                sk.label, p_d, caption=tag, combination=COMB_DIFFERENCE, target=body_key
                            )
            elif face_refs and abs(dist) > 1.0e-6:
                p_d = doc.add_parameter(
                    f"{obj_name}.FaceExtrude", dist, description=f"{obj_name} face extrude"
                )
                doc.add_face_operation(
                    body_key, FACE_EXTRUDE, p_d, references=face_refs, caption=f"{obj_name}.FaceExtrude"
                )

        # 3. Edit Mode: Bevel / Chamfer / Fillet (Ctrl+B)
        elif etype == "EDIT_BEVEL":
            body_key = ensure_uid_bootstrapped(uid, ev.get("pre_mesh"))
            if not body_key:
                continue
            width = max(float(ev.get("offset", 0.02)), 1.0e-4)
            segments = int(ev.get("segments", 1))
            profile = float(ev.get("profile", 0.5))
            clamp = bool(ev.get("clamp_overlap", True))
            is_chamfer = (segments <= 1) or (profile <= 0.15)
            shape_enum = BLEND_CHAMFER if is_chamfer else BLEND_FILLET
            kind_word = "Chamfer" if is_chamfer else "Fillet"

            edge_refs = [_dict_to_ref(r, REF_EDGE) for r in ev.get("selected_edges", [])]
            p_sz = doc.add_parameter(
                f"{obj_name}.{kind_word}Size",
                width,
                description=f"{obj_name} {kind_word.lower()} size",
            )
            if edge_refs:
                doc.add_blend(
                    body_key,
                    references=edge_refs,
                    size=p_sz,
                    shape=shape_enum,
                    clamp_overlap=clamp,
                    caption=f"{obj_name}.{kind_word}",
                )
            else:
                # If all edges were beveled or selection was empty, apply non-destructive angle bevel
                doc.add_bevel_modifier(
                    body_key,
                    size=p_sz,
                    shape=shape_enum,
                    limit_mode=BEVEL_LIMIT_ANGLE,
                    angle_rad=math.radians(25.0),
                    caption=f"{obj_name}.{kind_word}All",
                )

        # 4. Edit Mode: Inset Faces (I)
        elif etype == "EDIT_INSET":
            body_key = ensure_uid_bootstrapped(uid, ev.get("pre_mesh"))
            if not body_key:
                continue
            thickness = max(float(ev.get("thickness", 0.02)), 1.0e-5)
            depth = float(ev.get("depth", 0.0))
            face_refs = [_dict_to_ref(r, REF_FACE) for r in ev.get("selected_faces", [])]
            if face_refs:
                p_th = doc.add_parameter(f"{obj_name}.InsetWidth", thickness, description=f"{obj_name} inset border")
                p_dp = doc.add_parameter(f"{obj_name}.InsetDepth", depth, description=f"{obj_name} inset depth")
                doc.add_face_operation(
                    body_key,
                    FACE_INSET,
                    amount=p_th,
                    extent=p_dp,
                    references=face_refs,
                    caption=f"{obj_name}.Inset",
                )

        # 5. Edit Mode: Shrink/Fatten / Offset Faces (Alt+S)
        elif etype == "EDIT_OFFSET_FACES":
            body_key = ensure_uid_bootstrapped(uid, ev.get("pre_mesh"))
            if not body_key:
                continue
            offset_val = float(ev.get("offset", 0.01))
            if abs(offset_val) <= 1.0e-6:
                continue
            face_refs = [_dict_to_ref(r, REF_FACE) for r in ev.get("selected_faces", [])]
            all_selected = bool(ev.get("all_faces_selected", False))
            p_off = doc.add_parameter(f"{obj_name}.Offset", offset_val, description=f"{obj_name} face offset")
            if all_selected or not face_refs:
                doc.add_face_operation(body_key, FACE_OFFSET_BODY, amount=p_off, caption=f"{obj_name}.OffsetBody")
            else:
                doc.add_face_operation(
                    body_key, FACE_OFFSET, amount=p_off, references=face_refs, caption=f"{obj_name}.OffsetFaces"
                )

        # 6. Edit Mode: Solidify / Shell
        elif etype == "EDIT_SOLIDIFY":
            thickness = float(ev.get("thickness", 0.02))
            if abs(thickness) <= 1.0e-6:
                continue
            p_th = doc.add_parameter(f"{obj_name}.WallThickness", abs(thickness), description=f"{obj_name} wall thickness")
            body_key = ensure_uid_bootstrapped(uid, ev.get("pre_mesh"))
            if body_key:
                face_refs = [_dict_to_ref(r, REF_FACE) for r in ev.get("selected_faces", [])]
                op_kind = FACE_HOLLOW if face_refs else FACE_THICKEN
                doc.add_face_operation(
                    body_key, op_kind, amount=p_th, references=face_refs, caption=f"{obj_name}.Shell"
                )

        # 7. Edit Mode: Spin / Revolve
        elif etype == "EDIT_SPIN":
            angle = float(ev.get("angle", 2.0 * math.pi))
            axis_origin: Vec3 = tuple(ev.get("center", (0.0, 0.0, 0.0)))     # type: ignore[assignment]
            axis_dir: Vec3 = tuple(ev.get("axis", (0.0, 0.0, 1.0)))          # type: ignore[assignment]
            profile_pts_3d: List[Vec3] = [tuple(p) for p in ev.get("profile_points_3d", [])]  # type: ignore[misc]
            if len(profile_pts_3d) >= 3:
                rev_frame = Frame3D.revolve_sketch_frame(axis_origin, axis_dir)
                pts2 = [(abs(rev_frame.world_to_sketch(p)[0]), rev_frame.world_to_sketch(p)[1]) for p in profile_pts_3d]
                cleaned = clean_polygon_2d(pts2, ccw=True)
                if len(cleaned) >= 3:
                    sk = doc.add_sketch(rev_frame, caption=f"{obj_name}.SpinProfile")
                    ax0 = sk.sketch.pin_point((0.0, -1.0), "SpinAxisA")
                    ax1 = sk.sketch.pin_point((0.0, 1.0), "SpinAxisB")
                    ax_curve = sk.sketch.add_line(ax0, ax1, construction=True)
                    sk.sketch.add_pinned_polygon_loop(cleaned, ccw=True)
                    p_ang = doc.add_parameter(f"{obj_name}.SpinAngle", angle, low=-2 * math.pi, high=2 * math.pi)
                    existing = uid_to_body.get(uid, "")
                    comb = COMB_UNION if existing in doc.active_bodies else COMB_SEPARATE
                    uid_to_body[uid] = doc.add_revolve(
                        sk.label,
                        sk.sketch.identifier_of(ax_curve),
                        caption=f"{obj_name}.Revolve",
                        angle=p_ang,
                        combination=comb,
                        target=existing if comb == COMB_UNION else "",
                    )

        # 8. Edit Mode: Bridge Edge Loops -> Loft!
        elif etype == "EDIT_BRIDGE_LOFT":
            loops_3d = ev.get("loops_3d", [])
            if len(loops_3d) >= 2:
                sec_labels: List[str] = []
                for li, lp3 in enumerate(loops_3d):
                    pts3 = [tuple(p) for p in lp3]
                    if len(pts3) < 3:
                        continue
                    c = (
                        sum(p[0] for p in pts3) / len(pts3),
                        sum(p[1] for p in pts3) / len(pts3),
                        sum(p[2] for p in pts3) / len(pts3),
                    )
                    n_est = v3_norm(v3_sub(
                        (
                            sum(p[0] for p in loops_3d[-1]) / len(loops_3d[-1]),
                            sum(p[1] for p in loops_3d[-1]) / len(loops_3d[-1]),
                            sum(p[2] for p in loops_3d[-1]) / len(loops_3d[-1]),
                        ),
                        (
                            sum(p[0] for p in loops_3d[0]) / len(loops_3d[0]),
                            sum(p[1] for p in loops_3d[0]) / len(loops_3d[0]),
                            sum(p[2] for p in loops_3d[0]) / len(loops_3d[0]),
                        ),
                    ))
                    fr = Frame3D.from_origin_normal(c, n_est)
                    pts2 = [fr.world_to_sketch(p) for p in pts3]
                    sk = doc.add_sketch(fr, caption=f"{obj_name}.LoftSection{li + 1}")
                    if sk.sketch.add_pinned_polygon_loop(pts2, ccw=True):
                        sec_labels.append(sk.label)
                if len(sec_labels) >= 2:
                    existing = uid_to_body.get(uid, "")
                    comb = COMB_UNION if existing in doc.active_bodies else COMB_SEPARATE
                    uid_to_body[uid] = doc.add_loft(
                        sec_labels,
                        caption=f"{obj_name}.BridgeLoft",
                        closed=True,
                        combination=comb,
                        target=existing if comb == COMB_UNION else "",
                    )

        # 9. Edit Mode: Bisect Plane Cut
        elif etype == "EDIT_BISECT":
            body_key = ensure_uid_bootstrapped(uid, ev.get("pre_mesh"))
            if not body_key:
                continue
            plane_co: Vec3 = tuple(ev.get("plane_co", (0.0, 0.0, 0.0)))   # type: ignore[assignment]
            plane_no: Vec3 = tuple(ev.get("plane_no", (0.0, 0.0, 1.0)))   # type: ignore[assignment]
            clear_outer = bool(ev.get("clear_outer", False))
            clear_inner = bool(ev.get("clear_inner", False))
            if clear_outer or clear_inner:
                cut_dir = v3_norm(plane_no) if clear_outer else v3_scale(v3_norm(plane_no), -1.0)
                span = max(float(ev.get("body_span", 10.0)) * 3.0, 2.0)
                fr = Frame3D.from_origin_normal(plane_co, cut_dir)
                sk = doc.add_sketch(fr, caption=f"{obj_name}.BisectPlane")
                sk.sketch.add_parametric_rectangle(span, span)
                uid_to_body[uid] = doc.add_extrude(
                    sk.label,
                    span,
                    caption=f"{obj_name}.BisectCut",
                    combination=COMB_DIFFERENCE,
                    target=body_key,
                )

        # 10. Edit Mode: Destructive Mesh Boolean (MESH_OT_intersect_boolean)
        elif etype == "EDIT_BOOLEAN":
            body_key = ensure_uid_bootstrapped(uid, ev.get("host_mesh"))
            cutter_mesh = ev.get("cutter_mesh")
            if body_key and cutter_mesh:
                op_str = str(ev.get("operation", "DIFFERENCE"))
                comb = (
                    COMB_UNION if op_str == "UNION"
                    else COMB_INTERSECTION if op_str == "INTERSECT"
                    else COMB_DIFFERENCE
                )
                c_shape = recognize_analytic_cad_shape(
                    cutter_mesh.get("verts_world", []),
                    cutter_mesh.get("faces", []),
                )
                tool_body, _ = _emit_shape_descriptor(doc, c_shape, caption=f"{obj_name}.EditCutter")
                if tool_body:
                    doc.add_combine(body_key, tool_body, combination=comb, caption=f"{obj_name}.EditBoolean")

        # 11. Edit Mode: Face / Edge / Vertex Transform (Tweak, Scale, Rotate, Reshape)
        elif etype == "EDIT_TRANSFORM":
            body_key = ensure_uid_bootstrapped(uid, ev.get("pre_mesh"))
            if not body_key:
                continue
            mode = str(ev.get("transform_kind", "TRANSLATE"))
            face_refs = [_dict_to_ref(r, REF_FACE) for r in ev.get("selected_faces", [])]
            edge_refs = [_dict_to_ref(r, REF_EDGE) for r in ev.get("selected_edges", [])]
            vert_refs = [
                ReferenceSpec(
                    kind=REF_VERTEX,
                    name=f"Blender.Vert#{i + 1}",
                    captured=True,
                    position=tuple(v["position"]),  # type: ignore[arg-type]
                    category="Vertex",
                    size=0.01,
                )
                for i, v in enumerate(ev.get("selected_verts", []))
            ]

            if mode == "TRANSLATE" and face_refs:
                vec: Vec3 = tuple(ev.get("vector", (0.0, 0.0, 0.0)))  # type: ignore[assignment]
                mag = v3_len(vec)
                if mag > 1.0e-5:
                    p_tw = doc.add_parameter(f"{obj_name}.TweakDist", mag, description=f"{obj_name} face tweak")
                    doc.add_face_operation(
                        body_key,
                        FACE_TWEAK,
                        amount=p_tw,
                        references=face_refs,
                        points=[v3_norm(vec)],
                        caption=f"{obj_name}.FaceMove",
                    )
            elif mode == "SCALE" and face_refs:
                factor = float(ev.get("factor", 1.0))
                if factor > 1.0e-4 and abs(factor - 1.0) > 1.0e-4:
                    p_sc = doc.add_parameter(f"{obj_name}.FaceScale", factor, low=0.05, high=5.0)
                    doc.add_face_operation(
                        body_key, FACE_SCALE, amount=p_sc, references=face_refs, caption=f"{obj_name}.FaceScale"
                    )
            elif mode == "ROTATE" and face_refs:
                ang = float(ev.get("angle", 0.0))
                axis: Vec3 = tuple(ev.get("axis", (1.0, 0.0, 0.0)))  # type: ignore[assignment]
                if abs(ang) > 1.0e-5:
                    p_ang = doc.add_parameter(f"{obj_name}.FaceAngle", ang, low=-math.pi, high=math.pi)
                    doc.add_face_operation(
                        body_key,
                        FACE_ROTATE,
                        amount=p_ang,
                        references=face_refs,
                        points=[v3_norm(axis)],
                        caption=f"{obj_name}.FaceRotate",
                    )
            elif ev.get("placement"):
                all_refs = face_refs or edge_refs or vert_refs
                if all_refs:
                    pl = _dict_to_affine(ev["placement"])
                    if not pl.is_identity():
                        doc.add_face_operation(
                            body_key,
                            FACE_RESHAPE,
                            amount=0.0,
                            references=all_refs,
                            placement=pl,
                            caption=f"{obj_name}.Reshape",
                        )

        # 12. Edit Mode: Delete Faces / Dissolve Seam Edges
        elif etype == "EDIT_DELETE_FACES":
            body_key = ensure_uid_bootstrapped(uid, ev.get("pre_mesh"))
            face_refs = [_dict_to_ref(r, REF_FACE) for r in ev.get("selected_faces", [])]
            if body_key and face_refs:
                doc.add_face_operation(
                    body_key, FACE_DELETE, amount=0.0, references=face_refs, caption=f"{obj_name}.DeleteFaces"
                )

        elif etype == "EDIT_DISSOLVE":
            body_key = ensure_uid_bootstrapped(uid, ev.get("pre_mesh"))
            edge_refs = [_dict_to_ref(r, REF_EDGE) for r in ev.get("selected_edges", [])]
            if body_key:
                doc.add_face_operation(
                    body_key, FACE_HEAL, amount=0.0, references=edge_refs, caption=f"{obj_name}.Heal"
                )

        # 13. Object Mode: Transform / Duplicate / Delete / Join / Apply Modifier
        elif etype == "OBJECT_TRANSFORM":
            body_key = ensure_uid_bootstrapped(uid)
            if body_key and ev.get("delta_placement"):
                delta_aff = _dict_to_affine(ev["delta_placement"])
                if not delta_aff.is_identity():
                    doc.add_transform(body_key, delta_aff, caption=f"{obj_name}.Transform")
                    if ev.get("new_matrix"):
                        uid_last_matrix[uid] = _dict_to_affine(ev["new_matrix"])

        elif etype == "OBJECT_DUPLICATE":
            src_uid = str(ev.get("source_uid", ""))
            src_body = ensure_uid_bootstrapped(src_uid)
            if src_body and uid:
                delta_aff = _dict_to_affine(ev.get("delta_placement", {}))
                dup_body = doc.add_duplicate(src_body, delta_aff, caption=f"{obj_name}.Duplicate")
                if dup_body:
                    uid_to_body[uid] = dup_body

        elif etype == "OBJECT_DELETE":
            body_key = uid_to_body.get(uid)
            # Only remove if not still used as a live cutter by another object's Boolean modifier
            used_as_cutter = any(
                m.get("type") == "BOOLEAN" and m.get("tool_uid") == uid
                for mods in scene_modifiers.values()
                for m in mods
            )
            if body_key and not used_as_cutter:
                doc.add_remove(body_key, caption=f"{obj_name}.Delete")
                uid_to_body.pop(uid, None)

        elif etype == "OBJECT_JOIN":
            host_body = ensure_uid_bootstrapped(uid)
            for other_uid in ev.get("joined_uids", []):
                other_body = ensure_uid_bootstrapped(str(other_uid))
                if host_body and other_body and host_body != other_body:
                    doc.add_combine(host_body, other_body, combination=COMB_UNION, caption=f"{obj_name}.Join")
                    uid_to_body.pop(str(other_uid), None)

        elif etype == "APPLY_MODIFIER":
            body_key = ensure_uid_bootstrapped(uid)
            mod_data = ev.get("modifier", {})
            if body_key and mod_data:
                _compile_single_modifier(
                    doc,
                    uid=uid,
                    obj_name=obj_name,
                    body_key=body_key,
                    mod=mod_data,
                    applied=True,
                    uid_to_body=uid_to_body,
                    uid_to_curve=uid_to_curve,
                    ensure_uid_fn=ensure_uid_bootstrapped,
                    scene_objects=scene_objects,
                )

        elif etype == "PLUGIN_BOOLEAN":
            host_body = ensure_uid_bootstrapped(uid)
            cutter_uid = str(ev.get("cutter_uid", ""))
            cutter_body = ensure_uid_bootstrapped(cutter_uid, ev.get("cutter_shape_snap"))
            if host_body and cutter_body and host_body != cutter_body:
                op_str = str(ev.get("operation", "DIFFERENCE")).upper()
                comb = COMB_UNION if "UNION" in op_str else (COMB_INTERSECTION if "INTERSECT" in op_str else COMB_DIFFERENCE)
                doc.add_combine(host_body, cutter_body, combination=comb, caption=f"{obj_name}.PluginBool")
                uid_to_body.pop(cutter_uid, None)

        elif etype == "PLUGIN_MESH_OP":
            shape = ev.get("shape")
            if shape:
                old_body = uid_to_body.get(uid)
                new_body = _emit_recognized_shape(doc, obj_name, shape, combination=COMB_NEW)
                if new_body:
                    if old_body and old_body in doc.active_bodies and old_body != new_body:
                        doc.add_remove(old_body, caption=f"{obj_name}.ReplacePrePlugin")
                    uid_to_body[uid] = new_body

        elif etype in ("MODIFIER_ADD", "MODIFIER_UPDATE", "MODIFIER_REMOVE"):
            # Recorded in persistent event history; live stack is compiled from scene_modifiers below
            # while applied modifiers are compiled via APPLY_MODIFIER above.
            ensure_uid_bootstrapped(uid)

    # Ensure any remaining visible scene objects (e.g. untouched kit parts or cutters) are present!
    for s_uid, snap in scene_objects.items():
        if s_uid not in uid_to_body and s_uid not in uid_to_curve:
            if snap.get("visible", True) or any(
                m.get("type") == "BOOLEAN" and m.get("tool_uid") == s_uid
                for mods in scene_modifiers.values()
                for m in mods
            ):
                ensure_uid_bootstrapped(s_uid, snap)

    # Compile Live Non-Destructive Modifiers currently active on scene objects
    for s_uid, mods in scene_modifiers.items():
        if not mods:
            continue
        body_key = uid_to_body.get(s_uid) or ensure_uid_bootstrapped(s_uid)
        if not body_key or body_key not in doc.active_bodies:
            continue
        s_name = uid_to_name.get(s_uid, scene_objects.get(s_uid, {}).get("name", "Part"))
        for mod in mods:
            _compile_single_modifier(
                doc,
                uid=s_uid,
                obj_name=str(s_name),
                body_key=body_key,
                mod=mod,
                applied=False,
                uid_to_body=uid_to_body,
                uid_to_curve=uid_to_curve,
                ensure_uid_fn=ensure_uid_bootstrapped,
                scene_objects=scene_objects,
            )

    # Apply Studio MatCap & PBR ColourChannel appearance from Blender materials
    for s_uid, b_key in list(uid_to_body.items()):
        if b_key not in doc.active_bodies:
            continue
        snap = scene_objects.get(s_uid, {})
        app = snap.get("appearance", {})
        doc.paint_body(
            b_key,
            matcap=str(app.get("matcap", "CncAluminium")),
            rgb=app.get("rgb"),
            metallic=float(app.get("metallic", 0.15)),
            roughness=float(app.get("roughness", 0.42)),
            channel_name=str(app.get("material_name", "")),
        )
        if not snap.get("visible", True) or snap.get("display_type") in ("WIRE", "BOUNDS"):
            if b_key not in doc.hidden_bodies:
                doc.hidden_bodies.append(b_key)

    toml_output = doc.render()
    faults, facts = validate_solidarc_toml(toml_output)
    py_script = _generate_python_replay_script(doc)

    diagnostics = {
        "valid": len(faults) == 0,
        "faults": faults,
        "facts": facts,
        "recorded_events": len(events),
        "compiled_events": len(usable_events),
    }
    return (toml_output, py_script, diagnostics)


def _compile_single_modifier(
    doc: SolidArcDocumentWriter,
    uid: str,
    obj_name: str,
    body_key: str,
    mod: Dict[str, Any],
    applied: bool,
    uid_to_body: Dict[str, str],
    uid_to_curve: Dict[str, str],
    ensure_uid_fn: Any,
    scene_objects: Dict[str, Dict[str, Any]],
) -> None:
    mtype = str(mod.get("type", ""))
    mname = str(mod.get("name", mtype))

    if mtype == "BOOLEAN":
        tool_uid = str(mod.get("tool_uid", ""))
        if not tool_uid or tool_uid == uid:
            return
        tool_body = uid_to_body.get(tool_uid) or ensure_uid_fn(tool_uid)
        if not tool_body or tool_body not in doc.active_bodies:
            return
        op_str = str(mod.get("operation", "DIFFERENCE"))
        comb = (
            COMB_UNION if op_str == "UNION"
            else COMB_INTERSECTION if op_str == "INTERSECT"
            else COMB_DIFFERENCE
        )
        if applied:
            doc.add_combine(body_key, tool_body, combination=comb, caption=f"{obj_name}.{mname}")
            uid_to_body.pop(tool_uid, None)
        else:
            doc.add_boolean_modifier(
                body_key,
                tool_body,
                combination=comb,
                keep_tool=True,
                caption=f"{obj_name}.{mname}",
            )

    elif mtype == "BEVEL":
        width = max(float(mod.get("width", 0.02)), 1.0e-4)
        segments = int(mod.get("segments", 1))
        profile = float(mod.get("profile", 0.5))
        shape = BLEND_CHAMFER if (segments <= 1 or profile <= 0.15) else BLEND_FILLET
        kind_word = "Chamfer" if shape == BLEND_CHAMFER else "Fillet"
        limit_method = str(mod.get("limit_method", "ANGLE"))
        p_sz = doc.add_parameter(f"{obj_name}.{mname}_{kind_word}", width, description=f"{obj_name} {mname} size")

        snap = scene_objects.get(uid, {})
        weighted = snap.get("weighted_edges", [])

        if limit_method == "WEIGHT" and weighted:
            entries = []
            for idx, we in enumerate(weighted):
                ref = ReferenceSpec(
                    kind=REF_EDGE,
                    name=f"{obj_name}.WeightEdge#{idx + 1}",
                    captured=True,
                    position=tuple(we["position"]),   # type: ignore[arg-type]
                    direction=tuple(we["direction"]),  # type: ignore[arg-type]
                    category="Line",
                    size=float(we["size"]),
                )
                entries.append((ref, float(we["weight"])))
            grp_name = doc.add_edge_group(f"{obj_name}_{mname}_Edges", body_key, entries)
            doc.add_bevel_modifier(
                body_key,
                size=p_sz,
                shape=shape,
                limit_mode=BEVEL_LIMIT_EDGE_GROUP,
                edge_group=grp_name,
                caption=f"{obj_name}.{mname}",
            )
        else:
            angle_rad = float(mod.get("angle_limit", math.radians(30.0)))
            if limit_method == "NONE":
                angle_rad = math.radians(1.0)
            p_ang = doc.add_parameter(
                f"{obj_name}.{mname}_Angle",
                angle_rad,
                low=0.0,
                high=math.pi,
                description=f"{obj_name} bevel crease angle (rad)",
            )
            doc.add_bevel_modifier(
                body_key,
                size=p_sz,
                shape=shape,
                limit_mode=BEVEL_LIMIT_ANGLE,
                angle_rad=p_ang,
                caption=f"{obj_name}.{mname}",
            )

    elif mtype == "MIRROR":
        axes = mod.get("axes", [True, False, False])
        origin: Vec3 = tuple(mod.get("plane_origin", (0.0, 0.0, 0.0)))  # type: ignore[assignment]
        ax_vecs = mod.get("axis_vectors", [(1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)])
        use_clip = bool(mod.get("use_clip", False)) or any(mod.get("bisect", (False, False, False)))

        for axis_idx, active in enumerate(axes):
            if not active:
                continue
            n_vec: Vec3 = tuple(ax_vecs[axis_idx])  # type: ignore[assignment]
            refl = AffineMap3D.reflection(origin, n_vec)
            axis_lbl = "XYZ"[axis_idx]
            mirrored = doc.add_duplicate(body_key, refl, caption=f"{obj_name}.Mirror{axis_lbl}")
            if mirrored and use_clip:
                doc.add_combine(body_key, mirrored, combination=COMB_UNION, caption=f"{obj_name}.MirrorWeld{axis_lbl}")

    elif mtype == "ARRAY":
        count = max(2, int(mod.get("count", 2)))
        merge = bool(mod.get("use_merge", False))
        circ = mod.get("circular")
        p_cnt = doc.add_parameter(f"{obj_name}.{mname}_Count", float(count), low=1.0, high=max(64.0, count * 4.0))
        if circ:
            tot_ang = float(circ.get("total_angle", float(circ.get("step_angle", math.pi / 3.0)) * count))
            ax_orig = tuple(circ.get("axis_origin", circ.get("origin", (0.0, 0.0, 0.0))))
            ax_dir = tuple(circ.get("axis_direction", circ.get("axis", (0.0, 0.0, 1.0))))
            p_ang = doc.add_parameter(
                f"{obj_name}.{mname}_Sweep",
                tot_ang,
                low=-4.0 * math.pi,
                high=4.0 * math.pi,
            )
            doc.add_circular_array_modifier(
                body_key,
                count=p_cnt,
                axis_origin=ax_orig,        # type: ignore[arg-type]
                axis_direction=ax_dir,      # type: ignore[arg-type]
                angle_rad=p_ang,
                merge=merge,
                caption=f"{obj_name}.{mname}",
            )
        else:
            step_vec: Vec3 = tuple(mod.get("step_world", (1.0, 0.0, 0.0)))  # type: ignore[assignment]
            dist = v3_len(step_vec)
            if dist > 1.0e-6:
                p_dist = doc.add_parameter(f"{obj_name}.{mname}_Spacing", dist, description=f"{obj_name} array step")
                doc.add_linear_array_modifier(
                    body_key,
                    count=p_cnt,
                    direction=v3_norm(step_vec),
                    distance=p_dist,
                    merge=merge,
                    caption=f"{obj_name}.{mname}",
                )

    elif mtype == "SOLIDIFY":
        th = abs(float(mod.get("thickness", 0.02)))
        if th > 1.0e-5:
            p_th = doc.add_parameter(f"{obj_name}.{mname}_Thickness", th, description=f"{obj_name} solidify thickness")
            doc.add_face_operation(body_key, FACE_THICKEN, amount=p_th, caption=f"{obj_name}.{mname}")

    elif mtype == "CURVE":
        c_uid = str(mod.get("curve_uid", ""))
        c_lbl = uid_to_curve.get(c_uid)
        if not c_lbl and c_uid:
            ensure_uid_fn(c_uid)
            c_lbl = uid_to_curve.get(c_uid)
        if c_lbl:
            raw_ax = mod.get("deform_axis", 0)
            ax_map = {"POS_X": 0, "POS_Y": 1, "POS_Z": 2, "NEG_X": 3, "NEG_Y": 4, "NEG_Z": 5}
            ax_code = ax_map.get(str(raw_ax), int(raw_ax) if isinstance(raw_ax, (int, float)) else 0)
            doc.add_curve_bend_modifier(
                body_key,
                curve_label=c_lbl,
                deform_axis=ax_code,
                caption=f"{obj_name}.{mname}",
            )


def _generate_python_replay_script(doc: SolidArcDocumentWriter) -> str:
    """
    Emits a clean, self-contained Python CAD generator script alongside <stem>.solidarc
    so the user can also tweak PARAMETERS or batch-regenerate .solidarc files via Python.
    """
    toml_payload = doc.render()
    escaped_title = doc.title.replace('"', '\\"')
    lines = [
        "#!/usr/bin/env python3",
        '# Auto-generated by SolidArc Parametric CAD Recorder (Blender 5.3)',
        f'# Part Title: "{escaped_title}"',
        "# Edit PARAMETERS below or pass an output path to regenerate the parametric .solidarc CAD file.",
        "",
        "import re",
        "import sys",
        "from pathlib import Path",
        "",
        "PARAMETERS = {",
    ]
    for p in doc.parameters:
        lines.append(f'    "{p.name}": {toml_real(p.value)},  # [{toml_real(p.low)} .. {toml_real(p.high)}] {p.description}')
    lines.extend([
        "}",
        "",
        'SOLIDARC_TEMPLATE = r"""' + toml_payload.replace('"""', "'''") + '"""',
        "",
        "def _fmt_real(val: float) -> str:",
        '    s = f"{float(val):.9g}"',
        '    return s if ("." in s or "e" in s or "E" in s) else f"{s}.0"',
        "",
        "def build_solidarc(output_path: Path | None = None, overrides: dict[str, float] | None = None) -> str:",
        "    text = SOLIDARC_TEMPLATE",
        "    params = dict(PARAMETERS)",
        "    if overrides:",
        "        params.update(overrides)",
        "    for name, val in params.items():",
        "        pat = re.compile(",
        r'            rf"(Name\s*=\s*\x27{re.escape(name)}\x27\s*\nValue\s*=\s*)([-+0-9.eE]+)"',
        "        )",
        "        text = pat.sub(lambda m: m.group(1) + _fmt_real(val), text)",
        "    if output_path is not None:",
        '        output_path.write_text(text, encoding="utf-8")',
        "    return text",
        "",
        'if __name__ == "__main__":',
        '    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_suffix("")',
        "    build_solidarc(out)",
        '    print(f"Wrote SolidArc CAD document: {out}")',
        "",
    ])
    return "\n".join(lines)
