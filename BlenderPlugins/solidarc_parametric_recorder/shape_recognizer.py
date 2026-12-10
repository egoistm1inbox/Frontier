# SPDX-License-Identifier: GPL-3.0-or-later
"""
Analytic Mesh-to-CAD Shape Recognizer (Smart Bootstrap & Island Classifier).

Converts pre-existing Blender meshes (such as Blender 5.3's startup Default Cube,
boolean cutter objects, or custom extruded Edit-Mode islands) into exact parametric
SolidArc CAD primitives:
  - BOX (oriented rectangular block)
  - SPHERE (analytic revolved semicircle)
  - CYLINDER / TUBE (analytic circle or annular sketch + extrude)
  - PRISM (N-sided polygon sketch + extrude)
  - CONE / FRUSTUM (analytic revolved lathe profile or two-section loft)
  - TORUS (analytic revolved offset circle)
  - EXTRUDED_PROFILE (arbitrary 2D outer polygon + inner holes + extrude)
  - PLANAR_SHEET (2D planar profile sketch)
  - BBOX_SOLID (guaranteed watertight oriented bounding solid fallback)
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Sequence, Set, Tuple

from .geometry_math import (
    Frame3D,
    Vec2,
    Vec3,
    clean_polygon_2d,
    fit_axis_aligned_rect_2d,
    fit_circle_2d,
    signed_area_2d,
    v3_add,
    v3_centroid,
    v3_cross,
    v3_dist,
    v3_dot,
    v3_len,
    v3_norm,
    v3_scale,
    v3_sub,
)


def _face_normal_and_area(verts: Sequence[Vec3], face: Sequence[int]) -> Tuple[Vec3, float]:
    if len(face) < 3:
        return ((0.0, 0.0, 1.0), 0.0)
    p0 = verts[face[0]]
    nx = ny = nz = 0.0
    for i in range(1, len(face) - 1):
        u = v3_sub(verts[face[i]], p0)
        v = v3_sub(verts[face[i + 1]], p0)
        cr = v3_cross(u, v)
        nx += cr[0]
        ny += cr[1]
        nz += cr[2]
    mag = math.sqrt(nx * nx + ny * ny + nz * nz)
    if mag <= 1.0e-12:
        return ((0.0, 0.0, 1.0), 0.0)
    return ((nx / mag, ny / mag, nz / mag), 0.5 * mag)


def extract_boundary_loops_2d(
    verts_2d: Sequence[Vec2],
    faces: Sequence[Sequence[int]],
) -> Tuple[List[Vec2], List[List[Vec2]]]:
    """
    Given coplanar faces projected into 2D, finds all boundary half-edges (shared by only 1 face),
    chains them into closed loops, and separates the largest-area outer loop (CCW) from inner hole loops (CW).
    """
    edge_counts: Dict[Tuple[int, int], int] = {}
    directed: Dict[Tuple[int, int], Tuple[int, int]] = {}
    for f in faces:
        m = len(f)
        if m < 3:
            continue
        # Ensure face is CCW in 2D
        f_pts = [verts_2d[idx] for idx in f]
        ordered = list(f) if signed_area_2d(f_pts) >= 0.0 else list(reversed(f))
        for i in range(m):
            a = ordered[i]
            b = ordered[(i + 1) % m]
            undir = (min(a, b), max(a, b))
            edge_counts[undir] = edge_counts.get(undir, 0) + 1
            directed[undir] = (a, b)

    boundary_next: Dict[int, List[int]] = {}
    for undir, cnt in edge_counts.items():
        if cnt == 1:
            a, b = directed[undir]
            boundary_next.setdefault(a, []).append(b)

    loops: List[List[Vec2]] = []
    visited_edges: Set[Tuple[int, int]] = set()
    for start_v in list(boundary_next.keys()):
        for nxt in boundary_next.get(start_v, ()):
            if (start_v, nxt) in visited_edges:
                continue
            chain_idx = [start_v]
            cur = start_v
            step_next = nxt
            guard = 0
            while guard < 10000:
                guard += 1
                visited_edges.add((cur, step_next))
                if step_next == start_v:
                    break
                chain_idx.append(step_next)
                cands = [c for c in boundary_next.get(step_next, ()) if (step_next, c) not in visited_edges]
                if not cands:
                    break
                cur = step_next
                step_next = cands[0]
            if len(chain_idx) >= 3:
                loops.append([verts_2d[i] for i in chain_idx])

    if not loops:
        return ([], [])

    loops_with_area = [(abs(signed_area_2d(lp)), lp) for lp in loops]
    loops_with_area.sort(key=lambda item: item[0], reverse=True)
    outer = clean_polygon_2d(loops_with_area[0][1], ccw=True)
    holes = [clean_polygon_2d(lp, ccw=False) for _, lp in loops_with_area[1:] if len(lp) >= 3]
    holes = [h for h in holes if len(h) >= 3]
    return (outer, holes)


def recognize_analytic_cad_shape(
    verts_world: Sequence[Vec3],
    faces: Sequence[Sequence[int]],
    circle_min_verts: int = 14,
) -> Dict[str, object]:
    """
    Classifies world-space mesh geometry (verts_world, faces) into a structured CAD descriptor
    consumed directly by compiler.py to emit native SolidArc parametric steps.
    """
    n_verts = len(verts_world)
    if n_verts == 0:
        return {
            "kind": "BOX",
            "frame": Frame3D(),
            "width": 0.1,
            "depth": 0.1,
            "height": 0.1,
        }

    xs = [p[0] for p in verts_world]
    ys = [p[1] for p in verts_world]
    zs = [p[2] for p in verts_world]
    min_pt = (min(xs), min(ys), min(zs))
    max_pt = (max(xs), max(ys), max(zs))
    extents = (max_pt[0] - min_pt[0], max_pt[1] - min_pt[1], max_pt[2] - min_pt[2])
    diag = v3_len(extents)
    if diag <= 1.0e-6:
        return {
            "kind": "BOX",
            "frame": Frame3D(origin=min_pt),
            "width": 0.05,
            "depth": 0.05,
            "height": 0.05,
        }

    # 1. Check Planar 2D Sheet (zero thickness along some normal)
    if faces:
        n0, _ = _face_normal_and_area(verts_world, faces[0])
        p_ref = verts_world[faces[0][0]]
        max_plane_dev = max(abs(v3_dot(v3_sub(v, p_ref), n0)) for v in verts_world)
        if max_plane_dev <= 1.0e-4 * max(diag, 1.0):
            center = v3_centroid(verts_world)
            frame = Frame3D.from_origin_normal(center, n0)
            pts2 = [frame.world_to_sketch(v) for v in verts_world]
            outer, holes = extract_boundary_loops_2d(pts2, faces)
            if len(outer) >= 3:
                circ = fit_circle_2d(outer, min_vertices=circle_min_verts)
                rect = fit_axis_aligned_rect_2d(outer)
                return {
                    "kind": "PLANAR_SHEET",
                    "frame": frame,
                    "outer_loop": outer,
                    "inner_loops": holes,
                    "circle": circ,
                    "rect": rect,
                }

    # 2. Check Oriented 6-Face Rectangular Box (including Blender Default Cube & rotated/scaled boxes!)
    if n_verts == 8 and len(faces) == 6 and all(len(f) == 4 for f in faces):
        normals = [_face_normal_and_area(verts_world, f)[0] for f in faces]
        # Cluster into 3 antiparallel pairs
        axes: List[Vec3] = []
        for n in normals:
            if not any(abs(v3_dot(n, ax)) > 0.995 for ax in axes):
                axes.append(n)
        if len(axes) == 3:
            # Prefer axis closest to world +Z as extrusion normal
            axes.sort(key=lambda a: abs(a[2]), reverse=True)
            z_ax = axes[0] if axes[0][2] >= -1.0e-6 else v3_scale(axes[0], -1.0)
            x_ax = axes[1] if axes[1][0] >= -1.0e-6 else v3_scale(axes[1], -1.0)
            # Check orthogonality
            if abs(v3_dot(z_ax, x_ax)) < 0.01:
                y_ax = v3_norm(v3_cross(z_ax, x_ax))
                x_ax = v3_norm(v3_cross(y_ax, z_ax))
                center = v3_centroid(verts_world)
                u_vals = [v3_dot(v3_sub(v, center), x_ax) for v in verts_world]
                v_vals = [v3_dot(v3_sub(v, center), y_ax) for v in verts_world]
                w_vals = [v3_dot(v3_sub(v, center), z_ax) for v in verts_world]
                width = max(u_vals) - min(u_vals)
                depth = max(v_vals) - min(v_vals)
                height = max(w_vals) - min(w_vals)
                base_origin = v3_add(center, v3_scale(z_ax, min(w_vals)))
                frame = Frame3D(origin=base_origin, x_axis=x_ax, y_axis=y_ax, z_axis=z_ax)
                return {
                    "kind": "BOX",
                    "frame": frame,
                    "width": width,
                    "depth": depth,
                    "height": height,
                }

    # 3. Check Analytic Sphere (UV Sphere / Ico Sphere / RoundCube)
    # Note: A 2-ring cylinder has all 2N vertices equidistant from its center (sqrt(R^2 + (H/2)^2)),
    # so we ALSO verify all 3 world extents match diameter 2*R, >= 4 latitude slices exist, and no large N-gon cap exists!
    if n_verts >= 18 and min(extents) > 0.85 * max(extents):
        center = (
            0.5 * (min_pt[0] + max_pt[0]),
            0.5 * (min_pt[1] + max_pt[1]),
            0.5 * (min_pt[2] + max_pt[2]),
        )
        radii = [v3_dist(v, center) for v in verts_world]
        r_mean = sum(radii) / n_verts
        diam = 2.0 * r_mean
        distinct_z = {round((v[2] - center[2]) / max(r_mean * 0.05, 1.0e-6)) for v in verts_world}
        has_huge_cap = any(len(f) >= max(8, n_verts // 3) for f in faces)
        if (
            r_mean > 1.0e-5
            and not has_huge_cap
            and len(distinct_z) >= 4
            and all(abs(ex - diam) <= 0.10 * diam for ex in extents)
        ):
            max_rel = max(abs(r - r_mean) for r in radii) / r_mean
            if max_rel <= 0.018:
                return {
                    "kind": "SPHERE",
                    "center": center,
                    "radius": r_mean,
                }

    # 4. Group Coplanar Faces by Outward Normal to Detect Cylinders, Tubes, Cones, Prisms & General Extrusions!
    if faces:
        # Compute mesh centroid for outward normal verification
        body_center = v3_centroid(verts_world)
        plane_groups: List[Dict[str, object]] = []
        tol_d = 1.0e-3 * max(diag, 1.0)
        for fi, f in enumerate(faces):
            if len(f) < 3:
                continue
            n, area = _face_normal_and_area(verts_world, f)
            if area <= 1.0e-11:
                continue
            fc = v3_centroid([verts_world[i] for i in f])
            d = v3_dot(n, fc)
            placed = False
            for grp in plane_groups:
                gn: Vec3 = grp["normal"]  # type: ignore[assignment]
                gd: float = grp["d"]      # type: ignore[assignment]
                if v3_dot(n, gn) > 0.996 and abs(d - gd) <= tol_d:
                    grp["faces"].append(f)             # type: ignore[union-attr]
                    grp["area"] = grp["area"] + area   # type: ignore[operator]
                    placed = True
                    break
            if not placed:
                plane_groups.append({"normal": n, "d": d, "faces": [f], "area": area})

        plane_groups.sort(key=lambda g: float(g["area"]), reverse=True)

        # Look for antiparallel parallel cap pairs (Bottom cap & Top cap)
        best_pair: Optional[Tuple[Dict[str, object], Dict[str, object], float]] = None
        for i in range(min(len(plane_groups), 12)):
            for j in range(i + 1, min(len(plane_groups), 12)):
                g1 = plane_groups[i]
                g2 = plane_groups[j]
                n1: Vec3 = g1["normal"]  # type: ignore[assignment]
                n2: Vec3 = g2["normal"]  # type: ignore[assignment]
                if v3_dot(n1, n2) < -0.994:
                    # Prefer pair aligned with Z or largest cap area
                    score = float(g1["area"]) + float(g2["area"]) + 0.15 * abs(n1[2])
                    if best_pair is None or score > best_pair[2]:
                        best_pair = (g1, g2, score)

        if best_pair is not None:
            g_a, g_b, _ = best_pair
            na: Vec3 = g_a["normal"]  # type: ignore[assignment]
            # Let bottom cap be the one whose outward normal points opposite the sweep direction (prefer +Z sweep)
            ca = v3_centroid([verts_world[idx] for f in g_a["faces"] for idx in f])  # type: ignore[attr-defined]
            cb = v3_centroid([verts_world[idx] for f in g_b["faces"] for idx in f])  # type: ignore[attr-defined]
            sweep_vec = v3_sub(cb, ca)
            if sweep_vec[2] < -1.0e-5 or (abs(sweep_vec[2]) <= 1.0e-5 and sweep_vec[1] < 0.0):
                g_a, g_b = g_b, g_a
                ca, cb = cb, ca
                sweep_vec = v3_sub(cb, ca)

            axis = v3_norm(v3_scale(g_a["normal"], -1.0))  # type: ignore[arg-type]
            if v3_dot(sweep_vec, axis) < 0.0:
                axis = v3_scale(axis, -1.0)
            height = v3_dot(sweep_vec, axis)

            if height > 1.0e-4:
                # Check all mesh vertices lie between the two cap planes!
                elevs = [v3_dot(v3_sub(v, ca), axis) for v in verts_world]
                if min(elevs) >= -2.0 * tol_d and max(elevs) <= height + 2.0 * tol_d:
                    base_frame = Frame3D.from_origin_normal(ca, axis)
                    pts2_all = [base_frame.world_to_sketch(v) for v in verts_world]
                    outer_bot, holes_bot = extract_boundary_loops_2d(pts2_all, g_a["faces"])  # type: ignore[arg-type]
                    outer_top, holes_top = extract_boundary_loops_2d(pts2_all, g_b["faces"])  # type: ignore[arg-type]

                    if len(outer_bot) >= 3 and len(outer_top) >= 3:
                        area_bot = abs(signed_area_2d(outer_bot))
                        area_top = abs(signed_area_2d(outer_top))
                        circ_bot = fit_circle_2d(outer_bot, min_vertices=circle_min_verts)
                        circ_top = fit_circle_2d(outer_top, min_vertices=circle_min_verts)

                        # Case 4A: Analytic Cylinder / Hollow Tube!
                        if circ_bot is not None and circ_top is not None:
                            c_dist = math.hypot(
                                circ_bot.center[0] - circ_top.center[0],
                                circ_bot.center[1] - circ_top.center[1],
                            )
                            if c_dist <= 0.02 * max(circ_bot.radius, circ_top.radius):
                                exact_origin = base_frame.sketch_to_world(circ_bot.center, 0.0)
                                cyl_frame = Frame3D.from_origin_normal(exact_origin, axis, base_frame.x_axis)
                                if abs(circ_bot.radius - circ_top.radius) <= 0.015 * max(circ_bot.radius, circ_top.radius):
                                    bore_r: Optional[float] = None
                                    if len(holes_bot) == 1:
                                        fit_h = fit_circle_2d(holes_bot[0], min_vertices=max(8, circle_min_verts - 4))
                                        if fit_h is not None:
                                            bore_r = fit_h.radius
                                    return {
                                        "kind": "CYLINDER",
                                        "frame": cyl_frame,
                                        "radius": 0.5 * (circ_bot.radius + circ_top.radius),
                                        "inner_radius": bore_r,
                                        "height": height,
                                    }
                                else:
                                    # Analytic Conical Frustum!
                                    return {
                                        "kind": "CONE",
                                        "frame": cyl_frame,
                                        "radius1": circ_bot.radius,
                                        "radius2": circ_top.radius,
                                        "height": height,
                                    }

                        # Case 4B: Congruent Extruded Profile (Box, Hex Prism, L-Bracket, Plate with Holes!)
                        if abs(area_bot - area_top) <= 0.03 * max(area_bot, area_top, 1.0e-8):
                            rect = fit_axis_aligned_rect_2d(outer_bot)
                            if rect is not None and not holes_bot:
                                cxy, w, d = rect
                                box_origin = base_frame.sketch_to_world(cxy, 0.0)
                                return {
                                    "kind": "BOX",
                                    "frame": Frame3D(
                                        origin=box_origin,
                                        x_axis=base_frame.x_axis,
                                        y_axis=base_frame.y_axis,
                                        z_axis=base_frame.z_axis,
                                    ),
                                    "width": w,
                                    "depth": d,
                                    "height": height,
                                }
                            return {
                                "kind": "EXTRUDED_PROFILE",
                                "frame": base_frame,
                                "outer_loop": outer_bot,
                                "inner_loops": holes_bot,
                                "height": height,
                            }

                        # Case 4C: Tapered Polygonal Loft (e.g. 4-sided or 8-sided tapered bunker/frustum!)
                        if len(holes_bot) == 0 and len(holes_top) == 0:
                            return {
                                "kind": "TAPERED_LOFT",
                                "frame": base_frame,
                                "bottom_loop": outer_bot,
                                "top_loop": outer_top,
                                "height": height,
                            }

        # 5. Check Pointed Cone (1 circular/polygonal base cap + 1 apex vertex at opposite extreme!)
        if plane_groups:
            base_grp = plane_groups[0]
            axis = v3_norm(v3_scale(base_grp["normal"], -1.0))  # type: ignore[arg-type]
            c_base = v3_centroid([verts_world[idx] for f in base_grp["faces"] for idx in f])  # type: ignore[attr-defined]
            elevs = [v3_dot(v3_sub(v, c_base), axis) for v in verts_world]
            max_h = max(elevs)
            if min(elevs) >= -2.0 * tol_d and max_h > 1.0e-4:
                apex_verts = [v for v, e in zip(verts_world, elevs) if abs(e - max_h) <= 2.0 * tol_d]
                if len(apex_verts) == 1:
                    base_frame = Frame3D.from_origin_normal(c_base, axis)
                    pts2_all = [base_frame.world_to_sketch(v) for v in verts_world]
                    outer_bot, _ = extract_boundary_loops_2d(pts2_all, base_grp["faces"])  # type: ignore[arg-type]
                    circ_bot = fit_circle_2d(outer_bot, min_vertices=circle_min_verts)
                    if circ_bot is not None:
                        exact_origin = base_frame.sketch_to_world(circ_bot.center, 0.0)
                        apex_2d = base_frame.world_to_sketch(apex_verts[0])
                        if math.hypot(apex_2d[0] - circ_bot.center[0], apex_2d[1] - circ_bot.center[1]) <= 0.03 * circ_bot.radius:
                            return {
                                "kind": "CONE",
                                "frame": Frame3D.from_origin_normal(exact_origin, axis, base_frame.x_axis),
                                "radius1": circ_bot.radius,
                                "radius2": 0.0,
                                "height": max_h,
                            }

    # 6. Check Analytic Torus (vertices lie on constant minor radius around major circle)
    if n_verts >= 32:
        center = (
            0.5 * (min_pt[0] + max_pt[0]),
            0.5 * (min_pt[1] + max_pt[1]),
            0.5 * (min_pt[2] + max_pt[2]),
        )
        # Candidate torus axis is shortest bbox axis
        ax_idx = min(range(3), key=lambda k: extents[k])
        axis = (1.0, 0.0, 0.0) if ax_idx == 0 else ((0.0, 1.0, 0.0) if ax_idx == 1 else (0.0, 0.0, 1.0))
        t_frame = Frame3D.from_origin_normal(center, axis)
        cyl_coords = []
        for v in verts_world:
            uv = t_frame.world_to_sketch(v)
            z = t_frame.world_elevation(v)
            cyl_coords.append((math.hypot(uv[0], uv[1]), z))
        r_maj = 0.5 * (min(r for r, _ in cyl_coords) + max(r for r, _ in cyl_coords))
        if r_maj > 1.0e-4:
            minor_dists = [math.hypot(r - r_maj, z) for r, z in cyl_coords]
            r_min = sum(minor_dists) / len(minor_dists)
            if r_min > 1.0e-4 and r_min < r_maj * 0.98:
                rel_err = max(abs(d - r_min) for d in minor_dists) / r_min
                if rel_err <= 0.025:
                    return {
                        "kind": "TORUS",
                        "center": center,
                        "axis": axis,
                        "major_radius": r_maj,
                        "minor_radius": r_min,
                    }

    # 7. Guaranteed Watertight Bounding Block Fallback
    cx = 0.5 * (min_pt[0] + max_pt[0])
    cy = 0.5 * (min_pt[1] + max_pt[1])
    w = max(extents[0], 1.0e-3)
    d = max(extents[1], 1.0e-3)
    h = max(extents[2], 1.0e-3)
    return {
        "kind": "BOX",
        "frame": Frame3D(origin=(cx, cy, min_pt[2])),
        "width": w,
        "depth": d,
        "height": h,
    }
