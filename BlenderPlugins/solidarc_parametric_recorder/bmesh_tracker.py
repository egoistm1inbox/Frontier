# SPDX-License-Identifier: GPL-3.0-or-later
"""
Blender 5.3 BMesh, Selection Signature, Curve, Material & Modifier Snapshot Engine.

Designed specifically for Blender 4.2 - 5.3+:
  - Uses Blender 4.0+/5.3 generic float attributes ('bevel_weight_edge', 'bevel_weight_vert', 'crease_edge')
    and never calls removed Blender 3.x APIs (calc_normals_split / use_auto_smooth).
  - Non-intrusively snapshots pre-operation Edit-Mode selections (faces, merged coplanar face regions,
    circular edge loops, straight edges, vertices) BEFORE operators execute, so bevels, extrusions,
    insets, and face tweaks carry exact pre-edit B-Rep geometric signatures into SolidArc.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

from .geometry_math import (
    AffineMap3D,
    Frame3D,
    Vec2,
    Vec3,
    compute_edge_signature_data,
    compute_face_signature_data,
    detect_circular_edge_loops_3d,
    v3_centroid,
    v3_cross,
    v3_dist,
    v3_dot,
    v3_len,
    v3_norm,
    v3_sub,
)
from .shape_recognizer import extract_boundary_loops_2d

try:
    import bpy    # type: ignore[import-not-found]
    import bmesh  # type: ignore[import-not-found]
    BLENDER_AVAILABLE = True
except ImportError:
    bmesh = None
    bpy = None
    BLENDER_AVAILABLE = False


# ---------------------------------------------------------------------------
# Object Identity & Matrix Extraction
# ---------------------------------------------------------------------------

def ensure_object_uid(obj: Any) -> str:
    """Assign and return a persistent UUID-like tracking key stored on the Blender Object."""
    if obj is None:
        return ""
    existing = obj.get("_solidarc_uid", "")
    if existing:
        return str(existing)
    # Safe deterministic + pointer-salted ID when writing custom prop is allowed; fallback to session_uid
    session_uid = getattr(obj, "session_uid", None)
    uid = f"obj_{session_uid}" if session_uid is not None else f"obj_{obj.name}"
    try:
        obj["_solidarc_uid"] = uid
    except Exception:  # noqa: BLE001 — inside restricted depsgraph read context, fall back to session_uid
        pass
    return uid


def get_object_uid_readonly(obj: Any) -> str:
    if obj is None:
        return ""
    existing = obj.get("_solidarc_uid", "")
    if existing:
        return str(existing)
    session_uid = getattr(obj, "session_uid", None)
    return f"obj_{session_uid}" if session_uid is not None else f"obj_{obj.name}"


def matrix_world_to_affine(obj: Any) -> AffineMap3D:
    mw = obj.matrix_world
    rows = [
        [float(mw[0][0]), float(mw[0][1]), float(mw[0][2]), float(mw[0][3])],
        [float(mw[1][0]), float(mw[1][1]), float(mw[1][2]), float(mw[1][3])],
        [float(mw[2][0]), float(mw[2][1]), float(mw[2][2]), float(mw[2][3])],
        [0.0, 0.0, 0.0, 1.0],
    ]
    return AffineMap3D.from_rows_4x4(rows)


def extract_material_appearance(obj: Any) -> Dict[str, Any]:
    """Inspect active Blender Principled BSDF material to pick the closest SolidArc MatCap + linear RGB."""
    result: Dict[str, Any] = {
        "matcap": "CncAluminium",
        "rgb": None,
        "metallic": 0.15,
        "roughness": 0.42,
        "material_name": "",
    }
    if obj is None or not getattr(obj, "material_slots", None):
        return result
    mat = obj.active_material or obj.material_slots[0].material
    if mat is None:
        return result

    result["material_name"] = mat.name
    r, g, b = float(mat.diffuse_color[0]), float(mat.diffuse_color[1]), float(mat.diffuse_color[2])
    metallic = float(getattr(mat, "metallic", 0.0))
    roughness = float(getattr(mat, "roughness", 0.45))

    if getattr(mat, "use_nodes", False) and getattr(mat, "node_tree", None):
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                bc = node.inputs.get("Base Color")
                met = node.inputs.get("Metallic")
                rgh = node.inputs.get("Roughness")
                if bc is not None and hasattr(bc, "default_value"):
                    r, g, b = float(bc.default_value[0]), float(bc.default_value[1]), float(bc.default_value[2])
                if met is not None and hasattr(met, "default_value"):
                    metallic = float(met.default_value)
                if rgh is not None and hasattr(rgh, "default_value"):
                    roughness = float(rgh.default_value)
                break

    result["rgb"] = (r, g, b)
    result["metallic"] = metallic
    result["roughness"] = roughness

    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    if metallic >= 0.65:
        if r > 1.35 * b and g > 1.15 * b:
            result["matcap"] = "TurnedBrass" if g > 0.45 * r else "Copper"
        elif roughness < 0.18:
            result["matcap"] = "ClassAChrome"
        elif lum < 0.22:
            result["matcap"] = "GunmetalAnodized"
        else:
            result["matcap"] = "CncAluminium"
    else:
        if r > 0.55 and g < 0.25 and b < 0.25:
            result["matcap"] = "RedPlastic"
        elif b > 0.45 and b > 1.3 * r:
            result["matcap"] = "BluePaint"
        elif lum < 0.12:
            result["matcap"] = "GlossBlackPlastic" if roughness < 0.28 else "VulcanRubber"
        elif roughness > 0.72:
            result["matcap"] = "CadClay"
        else:
            result["matcap"] = "Studio"

    return result


# ---------------------------------------------------------------------------
# Mesh Geometry, Bevel Weights & Edit-Mode Selection Extraction
# ---------------------------------------------------------------------------

def snapshot_mesh_object(obj: Any, include_selection: bool = True) -> Dict[str, Any]:
    """
    Captures world-space vertices, polygon indices, edge bevel weights (Blender 5.3 'bevel_weight_edge'),
    and (when in EDIT_MESH and include_selection=True) rich pre-operation geometric signatures for all
    selected faces, merged coplanar face regions, circular edge loops, straight edges, and vertices.
    """
    uid = get_object_uid_readonly(obj)
    affine = matrix_world_to_affine(obj)
    me = obj.data

    verts_world: List[Vec3] = []
    faces: List[List[int]] = []
    weighted_edges: List[Dict[str, Any]] = []

    selected_faces_sig: List[Dict[str, Any]] = []
    selected_regions: List[Dict[str, Any]] = []
    selected_edges_sig: List[Dict[str, Any]] = []
    selected_verts_sig: List[Dict[str, Any]] = []
    sel_counts = {"verts": 0, "edges": 0, "faces": 0}

    is_edit = (getattr(obj, "mode", "OBJECT") == "EDIT") and (bmesh is not None) and getattr(me, "is_editmode", False)

    if is_edit:
        bm = bmesh.from_edit_mesh(me)
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()

        for v in bm.verts:
            co_w = affine.apply_point((float(v.co.x), float(v.co.y), float(v.co.z)))
            verts_world.append(co_w)
            if include_selection and v.select:
                sel_counts["verts"] += 1
                selected_verts_sig.append({
                    "index": v.index,
                    "position": co_w,
                })

        for f in bm.faces:
            f_indices = [v.index for v in f.verts]
            faces.append(f_indices)

        # Blender 5.3 edge bevel weight layer ('bevel_weight_edge' float layer)
        bw_layer = bm.edges.layers.float.get("bevel_weight_edge")
        if bw_layer is None and hasattr(bm.edges.layers, "bevel_weight"):
            bw_layer = bm.edges.layers.bevel_weight.active

        raw_sel_segments: List[Tuple[Vec3, Vec3]] = []
        for e in bm.edges:
            a = verts_world[e.verts[0].index]
            b = verts_world[e.verts[1].index]
            if bw_layer is not None:
                w_val = float(e[bw_layer])
                if w_val > 1.0e-4:
                    mid, tang, length = compute_edge_signature_data(a, b)
                    if length > 1.0e-6:
                        weighted_edges.append({
                            "position": mid,
                            "direction": tang,
                            "size": length,
                            "weight": w_val,
                        })
            if include_selection and e.select:
                sel_counts["edges"] += 1
                if v3_dist(a, b) > 1.0e-6:
                    raw_sel_segments.append((a, b))

        if include_selection and raw_sel_segments:
            circ_loops, line_segs = detect_circular_edge_loops_3d(raw_sel_segments)
            for cref in circ_loops:
                selected_edges_sig.append(cref)
            for idx_s, (a, b) in enumerate(line_segs):
                mid, tang, length = compute_edge_signature_data(a, b)
                selected_edges_sig.append({
                    "kind": 1,
                    "name": f"Blender.Edge#{idx_s + 1}",
                    "position": mid,
                    "direction": tang,
                    "category": "Line",
                    "size": length,
                    "endpoints": (a, b),
                })

        if include_selection:
            sel_bm_faces = [f for f in bm.faces if f.select and len(f.verts) >= 3]
            sel_counts["faces"] = len(sel_bm_faces)

            coplanar_buckets: List[Dict[str, Any]] = []
            for fi, f in enumerate(sel_bm_faces):
                f_verts_w = [verts_world[v.index] for v in f.verts]
                # World normal via Newell / cross
                p0 = f_verts_w[0]
                nx = ny = nz = 0.0
                area2 = 0.0
                for k in range(1, len(f_verts_w) - 1):
                    cr = v3_cross(v3_sub(f_verts_w[k], p0), v3_sub(f_verts_w[k + 1], p0))
                    nx += cr[0]
                    ny += cr[1]
                    nz += cr[2]
                n_mag = math.sqrt(nx * nx + ny * ny + nz * nz)
                if n_mag <= 1.0e-11:
                    continue
                n_w = (nx / n_mag, ny / n_mag, nz / n_mag)
                area2 = 0.5 * n_mag

                segs = [(f_verts_w[k], f_verts_w[(k + 1) % len(f_verts_w)]) for k in range(len(f_verts_w))]
                b_center, perim = compute_face_signature_data(segs)
                frame = Frame3D.from_origin_normal(b_center, n_w)
                loop2d = [frame.world_to_sketch(pt) for pt in f_verts_w]

                selected_faces_sig.append({
                    "kind": 0,
                    "name": f"Blender.Face#{fi + 1}",
                    "position": b_center,
                    "direction": n_w,
                    "category": "Plane",
                    "size": perim,
                    "normal": n_w,
                    "area": area2,
                    "frame": {
                        "origin": frame.origin,
                        "x_axis": frame.x_axis,
                        "y_axis": frame.y_axis,
                        "z_axis": frame.z_axis,
                    },
                    "loop2d": loop2d,
                })

                d_plane = v3_dot(n_w, b_center)
                placed = False
                for bkt in coplanar_buckets:
                    bn: Vec3 = bkt["normal"]
                    bd: float = bkt["d"]
                    if v3_dot(n_w, bn) > 0.996 and abs(d_plane - bd) <= 1.0e-3:
                        bkt["faces"].append([v.index for v in f.verts])
                        placed = True
                        break
                if not placed:
                    coplanar_buckets.append({
                        "normal": n_w,
                        "d": d_plane,
                        "origin": b_center,
                        "faces": [[v.index for v in f.verts]],
                    })

            for bkt in coplanar_buckets:
                r_frame = Frame3D.from_origin_normal(bkt["origin"], bkt["normal"])
                pts2_all = [r_frame.world_to_sketch(v) for v in verts_world]
                outer, holes = extract_boundary_loops_2d(pts2_all, bkt["faces"])
                if len(outer) >= 3:
                    selected_regions.append({
                        "normal": bkt["normal"],
                        "frame": {
                            "origin": r_frame.origin,
                            "x_axis": r_frame.x_axis,
                            "y_axis": r_frame.y_axis,
                            "z_axis": r_frame.z_axis,
                        },
                        "outer_loop": outer,
                        "inner_loops": holes,
                    })

    else:
        # Fast OBJECT mode RNA read
        for v in me.vertices:
            verts_world.append(affine.apply_point((float(v.co[0]), float(v.co[1]), float(v.co[2]))))
        for p in me.polygons:
            faces.append([int(vi) for vi in p.vertices])

        bw_attr = me.attributes.get("bevel_weight_edge") if hasattr(me, "attributes") else None
        if bw_attr is not None and getattr(bw_attr, "domain", "") == "EDGE":
            for ei, e in enumerate(me.edges):
                if ei < len(bw_attr.data):
                    w_val = float(bw_attr.data[ei].value)
                    if w_val > 1.0e-4:
                        a = verts_world[int(e.vertices[0])]
                        b = verts_world[int(e.vertices[1])]
                        mid, tang, length = compute_edge_signature_data(a, b)
                        if length > 1.0e-6:
                            weighted_edges.append({
                                "position": mid,
                                "direction": tang,
                                "size": length,
                                "weight": w_val,
                            })

    # Bounding summary for fast change detection
    if verts_world:
        xs = [p[0] for p in verts_world]
        ys = [p[1] for p in verts_world]
        zs = [p[2] for p in verts_world]
        bbox_min = (min(xs), min(ys), min(zs))
        bbox_max = (max(xs), max(ys), max(zs))
        centroid = v3_centroid(verts_world)
    else:
        bbox_min = bbox_max = centroid = (0.0, 0.0, 0.0)

    return {
        "uid": uid,
        "name": obj.name,
        "type": "MESH",
        "mode": getattr(obj, "mode", "OBJECT"),
        "visible": bool(obj.visible_get()) if hasattr(obj, "visible_get") else (not getattr(obj, "hide_viewport", False)),
        "display_type": str(getattr(obj, "display_type", "TEXTURED")),
        "matrix": {
            "col_x": affine.col_x,
            "col_y": affine.col_y,
            "col_z": affine.col_z,
            "shift": affine.shift,
        },
        "vert_count": len(verts_world),
        "face_count": len(faces),
        "bbox_min": bbox_min,
        "bbox_max": bbox_max,
        "centroid": centroid,
        "verts_world": verts_world,
        "faces": faces,
        "weighted_edges": weighted_edges,
        "selection_counts": sel_counts,
        "selected_faces": selected_faces_sig,
        "selected_regions": selected_regions,
        "selected_edges": selected_edges_sig,
        "selected_verts": selected_verts_sig,
        "appearance": extract_material_appearance(obj),
    }


# ---------------------------------------------------------------------------
# 3D Curve Snapshot (SpaceCurve + Optional Bevel Pipe!)
# ---------------------------------------------------------------------------

def snapshot_curve_object(obj: Any) -> Dict[str, Any]:
    uid = get_object_uid_readonly(obj)
    affine = matrix_world_to_affine(obj)
    cu = obj.data
    splines_out: List[Dict[str, Any]] = []

    for sp in getattr(cu, "splines", ()):
        closed = bool(getattr(sp, "use_cyclic_u", False))
        pts: List[Vec3] = []
        if sp.type == "BEZIER":
            bpts = sp.bezier_points
            n = len(bpts)
            for i in range(n):
                p0 = affine.apply_point(tuple(float(c) for c in bpts[i].co))  # type: ignore[arg-type]
                if i + 1 < n or closed:
                    nxt = bpts[(i + 1) % n]
                    h1 = affine.apply_point(tuple(float(c) for c in bpts[i].handle_right))  # type: ignore[arg-type]
                    h2 = affine.apply_point(tuple(float(c) for c in nxt.handle_left))       # type: ignore[arg-type]
                    p3 = affine.apply_point(tuple(float(c) for c in nxt.co))                # type: ignore[arg-type]
                    steps = 8
                    for s in range(steps):
                        t = s / steps
                        mt = 1.0 - t
                        bx = mt**3 * p0[0] + 3 * mt**2 * t * h1[0] + 3 * mt * t**2 * h2[0] + t**3 * p3[0]
                        by = mt**3 * p0[1] + 3 * mt**2 * t * h1[1] + 3 * mt * t**2 * h2[1] + t**3 * p3[1]
                        bz = mt**3 * p0[2] + 3 * mt**2 * t * h1[2] + 3 * mt * t**2 * h2[2] + t**3 * p3[2]
                        pts.append((bx, by, bz))
                    if not closed and i + 1 == n - 1:
                        pts.append(p3)
                else:
                    pts.append(p0)
        else:
            for pt in sp.points:
                pts.append(affine.apply_point((float(pt.co[0]), float(pt.co[1]), float(pt.co[2]))))

        # Deduplicate adjacent identical samples
        clean_pts: List[Vec3] = []
        for p in pts:
            if not clean_pts or v3_dist(p, clean_pts[-1]) > 1.0e-5:
                clean_pts.append(p)
        if len(clean_pts) >= 2:
            splines_out.append({
                "type": str(sp.type),
                "closed": closed,
                "points": clean_pts,
            })

    scale_avg = (v3_len(affine.col_x) + v3_len(affine.col_y) + v3_len(affine.col_z)) / 3.0
    bevel_depth = float(getattr(cu, "bevel_depth", 0.0)) * scale_avg
    extrude_h = float(getattr(cu, "extrude", 0.0)) * scale_avg

    return {
        "uid": uid,
        "name": obj.name,
        "type": "CURVE",
        "visible": bool(obj.visible_get()) if hasattr(obj, "visible_get") else True,
        "splines": splines_out,
        "bevel_depth": bevel_depth,
        "extrude": extrude_h,
        "dimensions": str(getattr(cu, "dimensions", "3D")),
        "appearance": extract_material_appearance(obj),
    }


# ---------------------------------------------------------------------------
# Non-Destructive Modifier Stack Snapshot (Blender 5.3 Compatible)
# ---------------------------------------------------------------------------

def snapshot_modifiers(obj: Any) -> List[Dict[str, Any]]:
    mods_out: List[Dict[str, Any]] = []
    if obj is None or not hasattr(obj, "modifiers"):
        return mods_out

    affine = matrix_world_to_affine(obj)
    scale_x = v3_len(affine.col_x)
    scale_y = v3_len(affine.col_y)
    scale_z = v3_len(affine.col_z)
    avg_scale = max((scale_x + scale_y + scale_z) / 3.0, 1.0e-6)

    for mod in obj.modifiers:
        if not getattr(mod, "show_viewport", True):
            continue
        mtype = str(mod.type)
        entry: Dict[str, Any] = {
            "name": str(mod.name),
            "type": mtype,
        }
        if mtype == "BOOLEAN":
            target_obj = getattr(mod, "object", None)
            entry["operation"] = str(getattr(mod, "operation", "DIFFERENCE"))  # DIFFERENCE, UNION, INTERSECT
            entry["solver"] = str(getattr(mod, "solver", "EXACT"))             # FLOAT, EXACT, MANIFOLD (5.x)
            entry["tool_uid"] = get_object_uid_readonly(target_obj) if target_obj is not None else ""
            entry["tool_name"] = target_obj.name if target_obj is not None else ""
            mods_out.append(entry)

        elif mtype == "BEVEL":
            # Blender 4.2 - 5.3: affect in {'EDGES', 'VERTICES'}, segments, width, profile, limit_method, angle_limit
            entry["affect"] = str(getattr(mod, "affect", "EDGES"))
            entry["width"] = float(getattr(mod, "width", 0.02)) * avg_scale
            entry["segments"] = int(getattr(mod, "segments", 1))
            entry["profile"] = float(getattr(mod, "profile", 0.5))
            entry["limit_method"] = str(getattr(mod, "limit_method", "ANGLE"))  # NONE, ANGLE, WEIGHT, VGROUP
            entry["angle_limit"] = float(getattr(mod, "angle_limit", math.radians(30.0)))
            entry["clamp_overlap"] = bool(getattr(mod, "use_clamp_overlap", True))
            mods_out.append(entry)

        elif mtype == "MIRROR":
            mirror_obj = getattr(mod, "mirror_object", None)
            m_aff = matrix_world_to_affine(mirror_obj) if mirror_obj is not None else affine
            use_ax = getattr(mod, "use_axis", (True, False, False))
            use_bisect = getattr(mod, "use_bisect_axis", (False, False, False))
            entry["axes"] = [bool(use_ax[0]), bool(use_ax[1]), bool(use_ax[2])]
            entry["bisect"] = [bool(use_bisect[0]), bool(use_bisect[1]), bool(use_bisect[2])]
            entry["use_clip"] = bool(getattr(mod, "use_clip", False))
            entry["plane_origin"] = m_aff.shift
            entry["axis_vectors"] = [
                v3_norm(m_aff.col_x, (1.0, 0.0, 0.0)),
                v3_norm(m_aff.col_y, (0.0, 1.0, 0.0)),
                v3_norm(m_aff.col_z, (0.0, 0.0, 1.0)),
            ]
            mods_out.append(entry)

        elif mtype == "ARRAY":
            count = max(1, int(getattr(mod, "count", 2)))
            entry["count"] = count
            entry["use_merge"] = bool(getattr(mod, "use_merge_vertices", False))
            use_rel = bool(getattr(mod, "use_relative_offset", True))
            use_const = bool(getattr(mod, "use_constant_offset", False))
            use_obj = bool(getattr(mod, "use_object_offset", False))
            offset_obj = getattr(mod, "offset_object", None)

            # Compute world step vector
            step_local = [0.0, 0.0, 0.0]
            if use_const:
                 disp = getattr(mod, "constant_offset_displace", (0.0, 0.0, 0.0))
                 step_local[0] += float(disp[0])
                 step_local[1] += float(disp[1])
                 step_local[2] += float(disp[2])
            if use_rel:
                rel = getattr(mod, "relative_offset_displace", (1.0, 0.0, 0.0))
                dims = getattr(obj, "dimensions", (1.0, 1.0, 1.0))
                # Obj.dimensions is scaled; divide by scale for local
                lx = float(dims[0]) / max(scale_x, 1.0e-6)
                ly = float(dims[1]) / max(scale_y, 1.0e-6)
                lz = float(dims[2]) / max(scale_z, 1.0e-6)
                step_local[0] += float(rel[0]) * lx
                step_local[1] += float(rel[1]) * ly
                step_local[2] += float(rel[2]) * lz

            step_world = affine.apply_vector((step_local[0], step_local[1], step_local[2]))
            entry["step_world"] = step_world

            # Detect radial circular array when using offset_object with rotation!
            entry["circular"] = None
            if use_obj and offset_obj is not None:
                off_aff = matrix_world_to_affine(offset_obj)
                rel_aff = off_aff.compose(affine.invert())
                trace = rel_aff.col_x[0] + rel_aff.col_y[1] + rel_aff.col_z[2]
                cos_theta = max(-1.0, min(1.0, 0.5 * (trace - 1.0)))
                theta = math.acos(cos_theta)
                if theta > 1.0e-3:
                    rx = rel_aff.col_y[2] - rel_aff.col_z[1]
                    ry = rel_aff.col_z[0] - rel_aff.col_x[2]
                    rz = rel_aff.col_x[1] - rel_aff.col_y[0]
                    axis_dir = v3_norm((rx, ry, rz), (0.0, 0.0, 1.0))
                    entry["circular"] = {
                        "axis_origin": off_aff.shift,
                        "axis_direction": axis_dir,
                        "step_angle": theta,
                        "total_angle": theta * count,
                    }
            mods_out.append(entry)

        elif mtype == "SOLIDIFY":
            entry["thickness"] = float(getattr(mod, "thickness", 0.02)) * avg_scale
            entry["offset"] = float(getattr(mod, "offset", -1.0))
            mods_out.append(entry)

        elif mtype == "SCREW":
            entry["angle"] = float(getattr(mod, "angle", 2.0 * math.pi))
            entry["screw_offset"] = float(getattr(mod, "screw_offset", 0.0)) * avg_scale
            ax_name = str(getattr(mod, "axis", "Z"))
            ax_local = (1.0, 0.0, 0.0) if ax_name == "X" else ((0.0, 1.0, 0.0) if ax_name == "Y" else (0.0, 0.0, 1.0))
            axis_obj = getattr(mod, "object", None)
            origin = matrix_world_to_affine(axis_obj).shift if axis_obj is not None else affine.shift
            entry["axis_origin"] = origin
            entry["axis_direction"] = v3_norm(affine.apply_vector(ax_local), (0.0, 0.0, 1.0))
            mods_out.append(entry)

        elif mtype == "CURVE":
            c_obj = getattr(mod, "object", None)
            ax_map = {
                "POS_X": 0, "NEG_X": 0,
                "POS_Y": 1, "NEG_Y": 1,
                "POS_Z": 2, "NEG_Z": 2,
            }
            entry["curve_uid"] = get_object_uid_readonly(c_obj) if c_obj is not None else ""
            entry["deform_axis"] = ax_map.get(str(getattr(mod, "deform_axis", "POS_X")), 0)
            mods_out.append(entry)

    return mods_out


# ---------------------------------------------------------------------------
# Ultra-Lightweight Metadata & Selection Helpers (Zero Mesh-Dump RAM Bloat!)
# ---------------------------------------------------------------------------

def snapshot_object_meta_light(obj: Any) -> Dict[str, Any]:
    """
    Captures ONLY compact scalar metadata (~180 bytes) for an object in RAM.
    NEVER copies or retains vertex/polygon arrays in memory!
    """
    uid = ensure_object_uid(obj)
    aff = matrix_world_to_affine(obj)
    meta: Dict[str, Any] = {
        "uid": uid,
        "name": str(obj.name),
        "type": str(obj.type),
        "visible": bool(obj.visible_get()) if hasattr(obj, "visible_get") else True,
        "display_type": str(getattr(obj, "display_type", "TEXTURED")),
        "matrix": {
            "col_x": aff.col_x,
            "col_y": aff.col_y,
            "col_z": aff.col_z,
            "shift": aff.shift,
        },
        "appearance": extract_material_appearance(obj),
    }
    if obj.type == "MESH" and obj.data is not None:
        me = obj.data
        if getattr(me, "is_editmode", False) and bmesh is not None:
            bm = bmesh.from_edit_mesh(me)
            meta["vert_count"] = len(bm.verts)
            meta["edge_count"] = len(bm.edges)
            meta["face_count"] = len(bm.faces)
            meta["weighted_edges"] = []
        else:
            meta["vert_count"] = len(me.vertices)
            meta["edge_count"] = len(me.edges)
            meta["face_count"] = len(me.polygons)
            # Only read weighted edges if a bevel_weight_edge attribute actually exists on the mesh
            bw_attr = getattr(me, "attributes", {}).get("bevel_weight_edge")
            if bw_attr is not None:
                snap_tmp = snapshot_mesh_object(obj, include_selection=False)
                meta["weighted_edges"] = snap_tmp.get("weighted_edges", [])
            else:
                meta["weighted_edges"] = []
    else:
        meta["vert_count"] = 0
        meta["edge_count"] = 0
        meta["face_count"] = 0
        meta["weighted_edges"] = []
    return meta


def get_edit_selection_counts(obj: Any) -> Optional[Tuple[int, int, int, int, int, int]]:
    """
    O(1)-fast Edit Mode topology + selection count tuple:
    (vert_count, edge_count, face_count, totvertsel, totedgesel, totfacesel).
    Allocates zero lists.
    """
    if obj is None or obj.type != "MESH" or obj.data is None or bmesh is None:
        return None
    me = obj.data
    if not getattr(me, "is_editmode", False):
        return None
    bm = bmesh.from_edit_mesh(me)
    # Count selected elements via C-level Mesh counters or fast BMesh generator
    tv = int(getattr(me, "total_vert_sel", sum(1 for v in bm.verts if v.select)))
    te = int(getattr(me, "total_edge_sel", sum(1 for e in bm.edges if e.select)))
    tf = int(getattr(me, "total_face_sel", sum(1 for f in bm.faces if f.select)))
    return (len(bm.verts), len(bm.edges), len(bm.faces), tv, te, tf)


def snapshot_edit_selection_compact(obj: Any) -> Dict[str, Any]:
    """
    Snapshots ONLY the currently selected edges/faces/regions/verts in Edit Mode
    and discards full vertex/face arrays immediately so RAM stays tiny!
    """
    full = snapshot_mesh_object(obj, include_selection=True)
    full.pop("verts_world", None)
    full.pop("faces", None)
    return full

