"""Procedural railway track: swept rails, sleepers, ballast along a polyline.

Railhead top is z=0 (matches car wheel convention): rails occupy
z = -0.185..0, sleepers -0.325..-0.165, ballast prism below that.
"""
from __future__ import annotations

import math

from mathutils import Vector

from .mesh_utils import Builder, euler

GAUGE = 1.435
RAIL_H = 0.185
SLEEPER_SPACING = 0.62

# rail cross-section (lateral u, vertical v) — closed loop, head at v=0
RAIL_PROFILE = [
    (-0.075, -0.185), (0.075, -0.185), (0.075, -0.158), (0.021, -0.138),
    (0.021, -0.050), (0.036, -0.032), (0.036, 0.0), (-0.036, 0.0),
    (-0.036, -0.032), (-0.021, -0.050), (-0.021, -0.138), (-0.075, -0.158),
]
# ballast trapezoid (u, v)
BALLAST_PROFILE = [
    (-1.45, -0.30), (1.45, -0.30), (1.85, -0.72), (-1.85, -0.72),
]


def resample_path(points, step=1.5):
    """Densify a polyline to ~`step` metre stations (keeps endpoints)."""
    out = [Vector((points[0][0], points[0][1]))]
    acc = 0.0
    for i in range(len(points) - 1):
        a = Vector((points[i][0], points[i][1]))
        b = Vector((points[i + 1][0], points[i + 1][1]))
        seg = b - a
        L = seg.length
        if L < 1e-9:
            continue
        d = seg / L
        t = step - acc
        while t < L:
            out.append(a + d * t)
            t += step
        acc = (acc + L) % step
        out.append(b.copy())
    # dedupe
    ded = [out[0]]
    for p in out[1:]:
        if (p - ded[-1]).length > 1e-4:
            ded.append(p)
    return ded


def path_lengths(points):
    cum = [0.0]
    for i in range(len(points) - 1):
        cum.append(cum[-1] + (Vector(points[i + 1]) - Vector(points[i])).length)
    return cum


def point_at(points, cum, s):
    """Position + yaw at arc-length s along polyline (points as Vector/xy)."""
    if s <= 0:
        d = Vector(points[1]) - Vector(points[0])
        return Vector(points[0]), math.atan2(d.y, d.x)
    total = cum[-1]
    if s >= total:
        d = Vector(points[-1]) - Vector(points[-2])
        return Vector(points[-1]), math.atan2(d.y, d.x)
    lo, hi = 0, len(cum) - 1
    while lo < hi - 1:
        mid = (lo + hi) // 2
        if cum[mid] <= s:
            lo = mid
        else:
            hi = mid
    a, b = Vector(points[lo]), Vector(points[lo + 1])
    t = (s - cum[lo]) / max(1e-9, cum[lo + 1] - cum[lo])
    p = a.lerp(b, t)
    d = b - a
    return p, math.atan2(d.y, d.x)


def _sweep(b: Builder, stations, profile, mat, smooth=True):
    """Extrude a closed (u,v) profile along a list of Vector2 stations."""
    n_s, n_p = len(stations), len(profile)
    if n_s < 2:
        return
    # tangents
    tans = []
    for i in range(n_s):
        if i == 0:
            t = stations[1] - stations[0]
        elif i == n_s - 1:
            t = stations[-1] - stations[-2]
        else:
            t = stations[i + 1] - stations[i - 1]
        tans.append(t.normalized())
    grid = []
    for i, p in enumerate(stations):
        t = tans[i]
        lat = Vector((-t.y, t.x))
        row = []
        for (u, v) in profile:
            row.append(b.bm.verts.new((p.x + lat.x * u, p.y + lat.y * u, v)))
        grid.append(row)
    faces = []
    for i in range(n_s - 1):
        for j in range(n_p):
            j2 = (j + 1) % n_p
            try:
                faces.append(b.bm.faces.new(
                    (grid[i][j], grid[i][j2], grid[i + 1][j2], grid[i + 1][j])))
            except ValueError:
                pass
    # end caps
    try:
        faces.append(b.bm.faces.new(tuple(reversed(grid[0]))))
        faces.append(b.bm.faces.new(tuple(grid[-1])))
    except ValueError:
        pass
    b._stamp(set(faces), mat)
    if smooth:
        for f in faces:
            f.smooth = True


def straight_path(length, angle_deg=90.0, origin=(0.0, 0.0), step=2.0):
    a = math.radians(angle_deg)
    d = Vector((math.cos(a), math.sin(a))) * (length / max(1, int(length / step)))
    n = max(2, int(round(length / step)))
    o = Vector(origin)
    return [o + d * i for i in range(n + 1)]


def arc_path(radius, angle_deg, origin=(0.0, 0.0), start_deg=0.0, step=2.0):
    """Arc polyline; origin = centre of the circle."""
    span = math.radians(angle_deg)
    n = max(4, int(abs(span) * radius / step))
    o = Vector(origin)
    a0 = math.radians(start_deg)
    pts = []
    for i in range(n + 1):
        a = a0 + span * i / n
        pts.append(o + Vector((math.cos(a), math.sin(a))) * radius)
    return pts


def s_curve_path(length, offset, origin=(0.0, 0.0), angle_deg=90.0,
                 segments=40):
    """S-curve: sinusoidal lateral offset over `length` along `angle`."""
    a = math.radians(angle_deg)
    fwd = Vector((math.cos(a), math.sin(a)))
    side = Vector((-fwd.y, fwd.x))
    o = Vector(origin)
    pts = []
    for i in range(segments + 1):
        t = i / segments
        lat = offset * math.sin(math.pi * t)
        pts.append(o + fwd * (length * t) + side * lat)
    return pts


def build_track(path_points, name="track") -> "bpy.types.Object":
    """Build rails + sleepers + ballast along a polyline of (x, y) points."""
    b = Builder()
    stations = resample_path(path_points, step=1.6)
    # ballast + two rails
    _sweep(b, stations, BALLAST_PROFILE, "ballast")
    for side in (-1, 1):
        off = GAUGE / 2 * side
        prof = [(u + off, v) for (u, v) in RAIL_PROFILE]
        _sweep(b, stations, prof, "rail")
    # sleepers
    cum = path_lengths(path_points)
    total = cum[-1]
    s = 0.15
    while s < total - 0.1:
        p, yaw = point_at(path_points, cum, s)
        b.box_rot((2.6, 0.24, 0.16), loc=(p.x, p.y, -0.245),
                  euler=euler(0, 0, yaw + math.pi / 2), mat='tie', bevel=0.02)
        s += SLEEPER_SPACING
    return b.to_object(name)


def path_to_dict(path_points, cum=None):
    """Serializable path (for manifests / engine-side re-use)."""
    cum = cum or path_lengths(path_points)
    return {"points": [[round(p[0], 3), round(p[1], 3)] for p in path_points],
            "length_m": round(cum[-1], 3)}
