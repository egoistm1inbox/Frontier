# SPDX-License-Identifier: GPL-3.0-or-later
"""
Pure-Python 3D vector, orthonormal right-handed frame, 2D polygon/circle/arc fitting,
and SolidArc topological signature math.

Runs identically inside Blender 5.3 and standalone Python 3.11+ validation suites.
Both Blender and SolidArc share a right-handed Z-up coordinate system in meters.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Iterable, List, Optional, Sequence, Tuple

Vec2 = Tuple[float, float]
Vec3 = Tuple[float, float, float]
Mat3 = Tuple[Vec3, Vec3, Vec3]  # Columns (col_x, col_y, col_z)

EPSILON = 1.0e-9


# ---------------------------------------------------------------------------
# 3D Vector Algebra
# ---------------------------------------------------------------------------

def v3_add(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def v3_sub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def v3_scale(a: Vec3, s: float) -> Vec3:
    return (a[0] * s, a[1] * s, a[2] * s)


def v3_dot(a: Vec3, b: Vec3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def v3_cross(a: Vec3, b: Vec3) -> Vec3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def v3_len(a: Vec3) -> float:
    return math.sqrt(v3_dot(a, a))


def v3_dist(a: Vec3, b: Vec3) -> float:
    return v3_len(v3_sub(a, b))


def v3_norm(a: Vec3, fallback: Vec3 = (0.0, 0.0, 1.0)) -> Vec3:
    mag = v3_len(a)
    if mag <= EPSILON:
        return fallback
    return (a[0] / mag, a[1] / mag, a[2] / mag)


def v3_lerp(a: Vec3, b: Vec3, t: float) -> Vec3:
    return (
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
    )


def v3_centroid(points: Sequence[Vec3]) -> Vec3:
    if not points:
        return (0.0, 0.0, 0.0)
    inv = 1.0 / len(points)
    sx = sum(p[0] for p in points)
    sy = sum(p[1] for p in points)
    sz = sum(p[2] for p in points)
    return (sx * inv, sy * inv, sz * inv)


# ---------------------------------------------------------------------------
# Affine Mapping (SolidArc PlacementX / PlacementY / PlacementZ / PlacementShift)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class AffineMap3D:
    """Represents x' = col_x * x + col_y * y + col_z * z + shift."""
    col_x: Vec3 = (1.0, 0.0, 0.0)
    col_y: Vec3 = (0.0, 1.0, 0.0)
    col_z: Vec3 = (0.0, 0.0, 1.0)
    shift: Vec3 = (0.0, 0.0, 0.0)

    def apply_point(self, p: Vec3) -> Vec3:
        return (
            self.col_x[0] * p[0] + self.col_y[0] * p[1] + self.col_z[0] * p[2] + self.shift[0],
            self.col_x[1] * p[0] + self.col_y[1] * p[1] + self.col_z[1] * p[2] + self.shift[1],
            self.col_x[2] * p[0] + self.col_y[2] * p[1] + self.col_z[2] * p[2] + self.shift[2],
        )

    def apply_vector(self, v: Vec3) -> Vec3:
        return (
            self.col_x[0] * v[0] + self.col_y[0] * v[1] + self.col_z[0] * v[2],
            self.col_x[1] * v[0] + self.col_y[1] * v[1] + self.col_z[1] * v[2],
            self.col_x[2] * v[0] + self.col_y[2] * v[1] + self.col_z[2] * v[2],
        )

    def determinant(self) -> float:
        return v3_dot(self.col_x, v3_cross(self.col_y, self.col_z))

    def is_identity(self, tol: float = 1.0e-7) -> bool:
        return (
            v3_dist(self.col_x, (1.0, 0.0, 0.0)) <= tol
            and v3_dist(self.col_y, (0.0, 1.0, 0.0)) <= tol
            and v3_dist(self.col_z, (0.0, 0.0, 1.0)) <= tol
            and v3_len(self.shift) <= tol
        )

    @staticmethod
    def translation(delta: Vec3) -> "AffineMap3D":
        return AffineMap3D(shift=(float(delta[0]), float(delta[1]), float(delta[2])))

    @staticmethod
    def reflection(plane_point: Vec3, plane_normal: Vec3) -> "AffineMap3D":
        """Exact mirror reflection across the plane through plane_point with unit normal n (det = -1)."""
        n = v3_norm(plane_normal)
        nx, ny, nz = n
        col_x = (1.0 - 2.0 * nx * nx, -2.0 * ny * nx, -2.0 * nz * nx)
        col_y = (-2.0 * nx * ny, 1.0 - 2.0 * ny * ny, -2.0 * nz * ny)
        col_z = (-2.0 * nx * nz, -2.0 * ny * nz, 1.0 - 2.0 * nz * nz)
        d = 2.0 * v3_dot(plane_point, n)
        shift = (d * nx, d * ny, d * nz)
        return AffineMap3D(col_x=col_x, col_y=col_y, col_z=col_z, shift=shift)

    @staticmethod
    def from_rows_4x4(rows: Sequence[Sequence[float]]) -> "AffineMap3D":
        """Convert standard 4x4 row-major matrix (such as Blender's Matrix) to column-form AffineMap3D."""
        col_x = (float(rows[0][0]), float(rows[1][0]), float(rows[2][0]))
        col_y = (float(rows[0][1]), float(rows[1][1]), float(rows[2][1]))
        col_z = (float(rows[0][2]), float(rows[1][2]), float(rows[2][2]))
        shift = (float(rows[0][3]), float(rows[1][3]), float(rows[2][3]))
        return AffineMap3D(col_x=col_x, col_y=col_y, col_z=col_z, shift=shift)

    def invert(self) -> "AffineMap3D":
        det = self.determinant()
        if abs(det) <= 1.0e-12:
            return AffineMap3D()
        inv_det = 1.0 / det
        # Rows of M^-1 are cross products of columns divided by det
        r0 = v3_scale(v3_cross(self.col_y, self.col_z), inv_det)
        r1 = v3_scale(v3_cross(self.col_z, self.col_x), inv_det)
        r2 = v3_scale(v3_cross(self.col_x, self.col_y), inv_det)
        col_x = (r0[0], r1[0], r2[0])
        col_y = (r0[1], r1[1], r2[1])
        col_z = (r0[2], r1[2], r2[2])
        sx = -v3_dot(r0, self.shift)
        sy = -v3_dot(r1, self.shift)
        sz = -v3_dot(r2, self.shift)
        return AffineMap3D(col_x=col_x, col_y=col_y, col_z=col_z, shift=(sx, sy, sz))

    def compose(self, before: "AffineMap3D") -> "AffineMap3D":
        """Return self(before(x)) — i.e. self * before."""
        return AffineMap3D(
            col_x=self.apply_vector(before.col_x),
            col_y=self.apply_vector(before.col_y),
            col_z=self.apply_vector(before.col_z),
            shift=self.apply_point(before.shift),
        )


# ---------------------------------------------------------------------------
# Right-Handed Orthonormal Sketch Plane Frame
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Frame3D:
    """
    Right-handed orthonormal frame matching SolidArc's Sketch step PlaneOrigin / PlaneXAxis / PlaneYAxis / PlaneZAxis.
    Guarantees |x| = |y| = |z| = 1 and x × y = z within < 1e-12 so ValidateSolidArc / SketcherDocumentCodec never refuses.
    """
    origin: Vec3 = (0.0, 0.0, 0.0)
    x_axis: Vec3 = (1.0, 0.0, 0.0)
    y_axis: Vec3 = (0.0, 1.0, 0.0)
    z_axis: Vec3 = (0.0, 0.0, 1.0)

    @staticmethod
    def from_origin_normal(origin: Vec3, normal: Vec3, x_hint: Optional[Vec3] = None) -> "Frame3D":
        z = v3_norm(normal, (0.0, 0.0, 1.0))
        if x_hint is None:
            x_hint = (1.0, 0.0, 0.0) if abs(z[0]) < 0.85 else (0.0, 1.0, 0.0)
        proj = v3_sub(x_hint, v3_scale(z, v3_dot(x_hint, z)))
        if v3_len(proj) <= 1.0e-6:
            alt = (0.0, 1.0, 0.0) if abs(z[1]) < 0.85 else (1.0, 0.0, 0.0)
            proj = v3_sub(alt, v3_scale(z, v3_dot(alt, z)))
        x = v3_norm(proj, (1.0, 0.0, 0.0))
        y = v3_norm(v3_cross(z, x), (0.0, 1.0, 0.0))
        # Re-orthogonalize x = y × z so x × y = z to machine precision
        x = v3_norm(v3_cross(y, z), x)
        z_exact = v3_norm(v3_cross(x, y), z)
        return Frame3D(
            origin=(float(origin[0]), float(origin[1]), float(origin[2])),
            x_axis=x,
            y_axis=y,
            z_axis=z_exact,
        )

    @staticmethod
    def revolve_sketch_frame(axis_origin: Vec3, axis_dir: Vec3, radial_hint: Optional[Vec3] = None) -> "Frame3D":
        """
        SolidArc Revolve convention (Assembly.py RevolveSolid.SketchPlane):
        Sketch local +X is radial, Sketch local +Y is the revolution axis, and PlaneZAxis = X × Y.
        """
        y = v3_norm(axis_dir, (0.0, 0.0, 1.0))
        hint = radial_hint if radial_hint is not None else ((1.0, 0.0, 0.0) if abs(y[0]) < 0.85 else (0.0, 1.0, 0.0))
        proj = v3_sub(hint, v3_scale(y, v3_dot(hint, y)))
        if v3_len(proj) <= 1.0e-6:
            alt = (0.0, 1.0, 0.0) if abs(y[1]) < 0.85 else (1.0, 0.0, 0.0)
            proj = v3_sub(alt, v3_scale(y, v3_dot(alt, y)))
        x = v3_norm(proj, (1.0, 0.0, 0.0))
        z = v3_norm(v3_cross(x, y), (0.0, -1.0, 0.0))
        y = v3_norm(v3_cross(z, x), y)
        return Frame3D(
            origin=(float(axis_origin[0]), float(axis_origin[1]), float(axis_origin[2])),
            x_axis=x,
            y_axis=y,
            z_axis=v3_norm(v3_cross(x, y), z),
        )

    def world_to_sketch(self, p: Vec3) -> Vec2:
        rel = v3_sub(p, self.origin)
        return (v3_dot(rel, self.x_axis), v3_dot(rel, self.y_axis))

    def world_elevation(self, p: Vec3) -> float:
        return v3_dot(v3_sub(p, self.origin), self.z_axis)

    def sketch_to_world(self, uv: Vec2, z: float = 0.0) -> Vec3:
        return (
            self.origin[0] + self.x_axis[0] * uv[0] + self.y_axis[0] * uv[1] + self.z_axis[0] * z,
            self.origin[1] + self.x_axis[1] * uv[0] + self.y_axis[1] * uv[1] + self.z_axis[1] * z,
            self.origin[2] + self.x_axis[2] * uv[0] + self.y_axis[2] * uv[1] + self.z_axis[2] * z,
        )

    def shifted(self, world_offset: Vec3) -> "Frame3D":
        return Frame3D(
            origin=v3_add(self.origin, world_offset),
            x_axis=self.x_axis,
            y_axis=self.y_axis,
            z_axis=self.z_axis,
        )


# ---------------------------------------------------------------------------
# 2D Polygon & Analytic Circle Fitting
# ---------------------------------------------------------------------------

def signed_area_2d(pts: Sequence[Vec2]) -> float:
    if len(pts) < 3:
        return 0.0
    acc = 0.0
    n = len(pts)
    for i in range(n):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % n]
        acc += x0 * y1 - x1 * y0
    return 0.5 * acc


def clean_polygon_2d(
    pts: Sequence[Vec2],
    ccw: bool = True,
    min_edge: float = 1.0e-5,
    collinear_cos: float = 1.0 - 1.0e-6,
) -> List[Vec2]:
    """Deduplicate micro-segments, collapse collinear straight spans, and enforce CCW (outer) or CW (hole) winding."""
    if not pts:
        return []
    dedup: List[Vec2] = []
    for p in pts:
        cand = (float(p[0]), float(p[1]))
        if not dedup or math.hypot(cand[0] - dedup[-1][0], cand[1] - dedup[-1][1]) > min_edge:
            dedup.append(cand)
    if len(dedup) >= 2 and math.hypot(dedup[0][0] - dedup[-1][0], dedup[0][1] - dedup[-1][1]) <= min_edge:
        dedup.pop()
    if len(dedup) < 3:
        return dedup

    changed = True
    while changed and len(dedup) > 3:
        changed = False
        n = len(dedup)
        for i in range(n):
            p_prev = dedup[(i - 1) % n]
            p_curr = dedup[i]
            p_next = dedup[(i + 1) % n]
            v1 = (p_curr[0] - p_prev[0], p_curr[1] - p_prev[1])
            v2 = (p_next[0] - p_curr[0], p_next[1] - p_curr[1])
            l1 = math.hypot(v1[0], v1[1])
            l2 = math.hypot(v2[0], v2[1])
            if l1 <= min_edge or l2 <= min_edge:
                dedup.pop(i)
                changed = True
                break
            dot = (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)
            if dot >= collinear_cos:
                dedup.pop(i)
                changed = True
                break

    area = signed_area_2d(dedup)
    if ccw and area < 0.0:
        dedup.reverse()
    elif (not ccw) and area > 0.0:
        dedup.reverse()
    return dedup


@dataclass(frozen=True)
class FittedCircle2D:
    center: Vec2
    radius: float
    max_rel_error: float


def fit_circle_2d(pts: Sequence[Vec2], min_vertices: int = 14, rel_tol: float = 0.015) -> Optional[FittedCircle2D]:
    """
    Algebraic Kasa circle fit + uniform angular coverage check on a closed 2D polygon.
    Detects when a faceted N-gon (N >= min_vertices, e.g. Blender's 16/24/32/64-vert cylinder or hole)
    is an analytic circle rather than a deliberate hex/octagonal prism.
    """
    n = len(pts)
    if n < min_vertices:
        return None

    mx = sum(p[0] for p in pts) / n
    my = sum(p[1] for p in pts) / n

    suu = suv = svv = suuu = svvv = suvv = svuu = 0.0
    for px, py in pts:
        u = px - mx
        v = py - my
        uu = u * u
        vv = v * v
        suu += uu
        suv += u * v
        svv += vv
        suuu += uu * u
        svvv += vv * v
        suvv += u * vv
        svuu += v * uu

    det = suu * svv - suv * suv
    if abs(det) <= 1.0e-14:
        return None

    rhs1 = 0.5 * (suuu + suvv)
    rhs2 = 0.5 * (svvv + svuu)
    uc = (rhs1 * svv - rhs2 * suv) / det
    vc = (suu * rhs2 - suv * rhs1) / det
    cx = mx + uc
    cy = my + vc

    radii = [math.hypot(px - cx, py - cy) for px, py in pts]
    r_mean = sum(radii) / n
    if r_mean <= 1.0e-6:
        return None

    max_err = max(abs(r - r_mean) for r in radii) / r_mean
    if max_err > rel_tol:
        return None

    # Verify full 2pi loop coverage (not just a small arc clustered on one side)
    angles = sorted(math.atan2(py - cy, px - cx) for px, py in pts)
    max_gap = 0.0
    for i in range(n):
        a0 = angles[i]
        a1 = angles[(i + 1) % n]
        gap = (a1 - a0) if i + 1 < n else (angles[0] + 2.0 * math.pi - a0)
        if gap > max_gap:
            max_gap = gap
    # For a full circle of n vertices, ideal gap is 2pi/n; allow up to 3.2x for slight unevenness
    if max_gap > max(3.2 * (2.0 * math.pi / n), 0.65):
        return None

    return FittedCircle2D(center=(cx, cy), radius=r_mean, max_rel_error=max_err)


def fit_axis_aligned_rect_2d(pts: Sequence[Vec2], rel_tol: float = 1.0e-4) -> Optional[Tuple[Vec2, float, float]]:
    """
    If pts is a 4-corner axis-aligned rectangle in the 2D sketch frame, returns (center_xy, width, depth).
    """
    if len(pts) != 4:
        return None
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    w = max_x - min_x
    d = max_y - min_y
    if w <= 1.0e-6 or d <= 1.0e-6:
        return None
    scale = max(w, d)
    corners = [
        (min_x, min_y),
        (max_x, min_y),
        (max_x, max_y),
        (min_x, max_y),
    ]
    for cx, cy in corners:
        if min(math.hypot(px - cx, py - cy) for px, py in pts) > rel_tol * scale:
            return None
    return ((0.5 * (min_x + max_x), 0.5 * (min_y + max_y)), w, d)


# ---------------------------------------------------------------------------
# SolidArc Exact Topological Signatures (TopologicalNaming.cpp parity)
# ---------------------------------------------------------------------------

def compute_face_signature_data(edge_segments_3d: Sequence[Tuple[Vec3, Vec3]]) -> Tuple[Vec3, float]:
    """
    Exact match for SolidArc's TopologicalNaming.cpp::CaptureSignature(ReferenceCategory::Face):
      - Position = MeasureFaceBoundaryCentre (edge-length-weighted midpoint average of all boundary loops)
      - Size     = sum of boundary edge lengths (face perimeter, NOT face area!)
    """
    wx = wy = wz = 0.0
    total_len = 0.0
    for a, b in edge_segments_3d:
        seg_len = v3_dist(a, b)
        if seg_len <= 1.0e-12:
            continue
        mid = v3_lerp(a, b, 0.5)
        wx += mid[0] * seg_len
        wy += mid[1] * seg_len
        wz += mid[2] * seg_len
        total_len += seg_len
    if total_len <= 1.0e-12:
        return ((0.0, 0.0, 0.0), 0.0)
    inv = 1.0 / total_len
    return ((wx * inv, wy * inv, wz * inv), total_len)


def compute_edge_signature_data(a: Vec3, b: Vec3) -> Tuple[Vec3, Vec3, float]:
    """
    Exact match for SolidArc's TopologicalNaming.cpp::CaptureSignature(ReferenceCategory::Edge) on a line edge:
      - Position  = midpoint
      - Direction = unit tangent
      - Size      = edge length
    """
    mid = v3_lerp(a, b, 0.5)
    diff = v3_sub(b, a)
    length = v3_len(diff)
    direction = v3_norm(diff, (1.0, 0.0, 0.0))
    return (mid, direction, length)


def detect_circular_edge_loops_3d(
    segments: Sequence[Tuple[Vec3, Vec3]],
    min_segments: int = 12,
    rel_tol: float = 0.02,
) -> Tuple[List[dict], List[Tuple[Vec3, Vec3]]]:
    """
    Partitions a set of selected 3D mesh edges into:
      1) Closed coplanar circular edge loops (collapsed into a single SolidArc 'Circle' edge signature
         with Position = circle parameter midpoint (-R along PlaneXAxis), Direction = tangent, Size = 2*pi*R!)
      2) Remaining individual straight 'Line' edge segments.

    Why Position = center - R * x_axis?
    In SolidArc, a Sketch Circle extruded in FloorFrame/FrameAt is parameterized θ ∈ [0, 2π] starting at +X,
    so EdgeMiddle evaluates at τ = π, giving Position = center - R * Frame.XAxis and Direction = -Frame.YAxis
    (with Separation checking |Dot(Present.Direction, Wanted.Direction)| and Distance <= Size = 2*pi*R!).
    Because Size = 2*pi*R is 6.28*R while Distance between ANY two points on the circle is at most 2*R (<< 6.28*R),
    SolidArc's ResolveReference geometric rebind matches the exact circular rim unambiguously!
    """
    if len(segments) < min_segments:
        return ([], list(segments))

    # Quantize endpoints to chain connected components
    quant = 1.0e-5
    def qkey(p: Vec3) -> Tuple[int, int, int]:
        return (round(p[0] / quant), round(p[1] / quant), round(p[2] / quant))

    adj: dict[Tuple[int, int, int], List[int]] = {}
    seg_keys: List[Tuple[Tuple[int, int, int], Tuple[int, int, int]]] = []
    for idx, (a, b) in enumerate(segments):
        ka, kb = qkey(a), qkey(b)
        seg_keys.append((ka, kb))
        adj.setdefault(ka, []).append(idx)
        adj.setdefault(kb, []).append(idx)

    visited = [False] * len(segments)
    circle_refs: List[dict] = []
    leftover: List[Tuple[Vec3, Vec3]] = []

    for start_idx in range(len(segments)):
        if visited[start_idx]:
            continue
        comp_indices: List[int] = []
        stack = [start_idx]
        visited[start_idx] = True
        while stack:
            cur = stack.pop()
            comp_indices.append(cur)
            ka, kb = seg_keys[cur]
            for k in (ka, kb):
                for nb in adj.get(k, ()):
                    if not visited[nb]:
                        visited[nb] = True
                        stack.append(nb)

        if len(comp_indices) < min_segments:
            for i in comp_indices:
                leftover.append(segments[i])
            continue

        # Check 2-regular closed loop
        verts_in_comp: dict[Tuple[int, int, int], Vec3] = {}
        deg: dict[Tuple[int, int, int], int] = {}
        for i in comp_indices:
            a, b = segments[i]
            ka, kb = seg_keys[i]
            verts_in_comp[ka] = a
            verts_in_comp[kb] = b
            deg[ka] = deg.get(ka, 0) + 1
            deg[kb] = deg.get(kb, 0) + 1

        if any(d != 2 for d in deg.values()):
            for i in comp_indices:
                leftover.append(segments[i])
            continue

        pts3 = list(verts_in_comp.values())
        c3 = v3_centroid(pts3)
        # Estimate plane normal from cross products around centroid
        nx = ny = nz = 0.0
        m = len(pts3)
        for i in range(m):
            u = v3_sub(pts3[i], c3)
            v = v3_sub(pts3[(i + 1) % m], c3)
            cr = v3_cross(u, v)
            if nx * cr[0] + ny * cr[1] + nz * cr[2] < 0.0:
                cr = (-cr[0], -cr[1], -cr[2])
            nx += cr[0]
            ny += cr[1]
            nz += cr[2]
        n_len = math.sqrt(nx * nx + ny * ny + nz * nz)
        if n_len <= 1.0e-10:
            for i in comp_indices:
                leftover.append(segments[i])
            continue

        frame = Frame3D.from_origin_normal(c3, (nx / n_len, ny / n_len, nz / n_len))
        max_z = max(abs(frame.world_elevation(p)) for p in pts3)
        pts2 = [frame.world_to_sketch(p) for p in pts3]
        fitted = fit_circle_2d(pts2, min_vertices=min_segments, rel_tol=rel_tol)
        if fitted is None or max_z > rel_tol * max(fitted.radius, 1.0e-4):
            for i in comp_indices:
                leftover.append(segments[i])
            continue

        world_center = frame.sketch_to_world(fitted.center, 0.0)
        # Match SolidArc's τ = π midpoint on a circle constructed in FrameAt(world_center, normal)
        canon_frame = Frame3D.from_origin_normal(world_center, frame.z_axis)
        mid_pos = v3_sub(world_center, v3_scale(canon_frame.x_axis, fitted.radius))
        mid_tan = v3_scale(canon_frame.y_axis, -1.0)
        circle_refs.append({
            "kind": 1,  # ReferenceCategory::Edge
            "name": "Blender.CircleEdge",
            "position": mid_pos,
            "direction": mid_tan,
            "category": "Circle",
            "size": 2.0 * math.pi * fitted.radius,
            "center": world_center,
            "radius": fitted.radius,
            "normal": canon_frame.z_axis,
        })

    return (circle_refs, leftover)
