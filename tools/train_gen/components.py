"""Reusable rolling-stock components: wheelsets, bogies, couplers, ladders,
handrails, brake gear, steps.  All dimensions in metres, railhead at z=0.

Conventions: car length along Y (+Y = front), width along X, up = +Z.
"""
from __future__ import annotations

import math

from mathutils import Vector

from .mesh_utils import Builder, euler

# --------------------------------------------------------------- standards --
RAILHEAD_Z = 0.0
WHEEL_R = 0.44              # tread radius -> axle centre at z=0.44
AXLE_Z = WHEEL_R
GAUGE = 1.435
WHEEL_CENTRE_X = 0.7215     # back-to-back 1.353 m + half tread width
WHEEL_W = 0.09
AXLE_HALF = 1.02
TRUCK_WHEELBASE = 1.85
COUPLER_Z = 0.88
COUPLER_SNAP = 0.45         # empties sit this far past the car end face


# --------------------------------------------------------------- wheelset --
def wheel_profile():
    """(radius, axial-x) profile for a standard tread+flange rail wheel.

    Built with the flange on +X; mirror by rotating the wheelset part.
    """
    hw = WHEEL_W / 2
    return [
        (0.040, -hw),          # bore (hidden behind axle)
        (0.150, -hw),          # outer face
        (0.300, -hw + 0.004),
        (0.415, -hw + 0.008),  # tread outer chamfer start
        (WHEEL_R, -hw + 0.014),
        (WHEEL_R, hw - 0.030),  # tread across
        (0.462, hw - 0.026),    # flange root
        (0.487, hw - 0.014),    # flange slope
        (0.492, hw - 0.004),    # flange tip
        (0.487, hw),
        (0.300, hw),
        (0.150, hw),
        (0.040, hw - 0.002),
    ]


def add_wheelset(b: Builder, name_y: float) -> None:
    """Two wheels + axle; mesh origin at axle centre (rotation = spin)."""
    prof = wheel_profile()
    # left wheel: flange toward +X (inner)
    b.lathe(prof, loc=(-WHEEL_CENTRE_X, 0, 0), axis='X', mat='truck',
            steps=26)
    # right wheel: flange toward -X (inner) -> flip axial dir (rot X 180)
    from mathutils import Matrix
    b.lathe(prof, loc=(WHEEL_CENTRE_X, 0, 0), axis='X', mat='truck',
            steps=26,
            pre=Matrix.Rotation(math.pi, 4, 'X'))
    # axle
    b.cyl(0.062, AXLE_HALF * 2, loc=(0, 0, 0), euler=euler(0, math.pi / 2, 0),
          mat='dark_steel', seg=14)
    # axle centre collar
    b.cyl(0.10, 0.10, loc=(0, 0, 0), euler=euler(0, math.pi / 2, 0),
          mat='dark_steel', seg=14)
    # hub caps on outer faces
    for sx in (-1, 1):
        b.cyl(0.135, 0.05,
              loc=(sx * (WHEEL_CENTRE_X + WHEEL_W / 2 + 0.01), 0, 0),
              euler=euler(0, math.pi / 2, 0), mat='dark_steel', seg=14,
              bevel=0.006)


# ------------------------------------------------------------------ bogie --
def add_truck(b: Builder, wheelbase: float = TRUCK_WHEELBASE) -> None:
    """Freight-style 2-axle bogie in truck-local space.

    Origin = pivot at axle height, centreline.  Rail plane at local z=-0.44.
    """
    tf = "truck"
    ds = "dark_steel"
    half = wheelbase / 2
    # --- sideframes (above wheels, outside them)
    for sx in (-1, 1):
        x = sx * 0.95
        # main sideframe beam, raised centre
        b.box((0.16, wheelbase + 0.55, 0.22), loc=(x, 0, 0.20), mat=tf,
              bevel=0.02)
        b.box((0.17, 0.55, 0.30), loc=(x, 0, 0.24), mat=tf, bevel=0.025)
        # pedestal jaws over axle boxes
        for sy in (-1, 1):
            y = sy * half
            b.box((0.22, 0.30, 0.34), loc=(x, y, 0.02), mat=tf, bevel=0.02)
            # axle box (journal cover)
            b.box((0.23, 0.27, 0.30), loc=(x, y, -0.01), mat=ds, bevel=0.03)
            b.cyl(0.085, 0.06, loc=(x - sx * 0.13, y, 0.0),
                  euler=euler(0, math.pi / 2, 0), mat=ds, seg=12, bevel=0.008)
        # springs between pedestal and centre (visible from the side)
        spring_y = half * 0.30, half * 0.38, -half * 0.30, -half * 0.38
        for yy in spring_y:
            b.cyl(0.070, 0.24, loc=(x, yy, 0.16), mat='steel', seg=12,
                  bevel=0.01)
            b.cyl(0.055, 0.05, loc=(x, yy, 0.30), mat='steel', seg=12)
        # control rod (diagonal from axle box to bolster)
        rod_len = half * 0.78
        ang = math.degrees(math.atan2(0.14, rod_len))
        b.box_rot((0.06, rod_len, 0.07), loc=(x, half * 0.66, 0.03),
                  euler=euler(math.radians(-ang), 0, 0), mat=ds, bevel=0.012)
        b.box_rot((0.06, rod_len, 0.07), loc=(x, -half * 0.66, 0.03),
                  euler=euler(math.radians(ang), 0, 0), mat=ds, bevel=0.012)

    # --- bolster + centre plate
    b.box((2.05, 0.52, 0.26), loc=(0, 0, 0.40), mat=tf, bevel=0.03)
    b.cyl(0.30, 0.07, loc=(0, 0, 0.565), mat='steel', seg=20, bevel=0.01)
    for sx in (-1, 1):   # side bearers
        b.box((0.34, 0.44, 0.08), loc=(sx * 0.80, 0, 0.545), mat=ds,
              bevel=0.015)
    # --- brake cylinder + rods
    b.cyl(0.165, 0.46, loc=(0, 0.30, 0.14), euler=euler(0, math.pi / 2, 0),
          mat=ds, seg=14, bevel=0.01)
    b.tube([(0.24, 0.30, 0.14), (0.60, 0.30, 0.10)], r=0.022, mat=ds, seg=8)

    # --- brake shoes + hangers at each wheel (inner side of tread)
    for sx in (-1, 1):
        for sy in (-1, 1):
            y = sy * half - 0.13 * (1 if wheelbase < 2.2 else 1.4)
            x = sx * (WHEEL_CENTRE_X - 0.068)
            b.box_rot((0.045, 0.13, 0.30), loc=(x, y, 0.10),
                      euler=euler(math.radians(-14), 0, 0), mat=ds,
                      bevel=0.012)
            b.box((0.03, 0.035, 0.40), loc=(x, y, 0.36), mat=ds, bevel=0.008)


# ---------------------------------------------------------------- coupler --
def add_coupler(b: Builder, end: int, car_half_len: float) -> None:
    """AAR knuckle coupler on `end` (+1 front / -1 rear).  Built in car space."""
    face = end * car_half_len
    z = COUPLER_Z
    ds = "dark_steel"
    b.box((0.26, 0.95, 0.26), loc=(0, face - end * 0.42, z), mat=ds,
          bevel=0.03)                                   # draft gear pocket
    b.box((0.15, 0.80, 0.15), loc=(0, face + end * 0.10, z), mat=ds,
          bevel=0.02)                                   # shank
    b.box((0.25, 0.30, 0.30), loc=(0, face + end * 0.48, z), mat=ds,
          bevel=0.04)                                   # head casting
    # knuckle (swings toward the centreline)
    b.box_rot((0.21, 0.34, 0.25),
              loc=(0.055 * end, face + end * 0.66, z),
              euler=euler(0, 0, -0.55 * end), mat=ds, bevel=0.045)
    # knuckle pin
    b.cyl(0.032, 0.26, loc=(0.02 * end, face + end * 0.56, z + 0.16),
          mat='steel', seg=10)
    # uncoupling lever
    b.tube([(0.46 * end, face - end * 0.28, z + 0.16),
            (0.30 * end, face + end * 0.18, z + 0.16),
            (0.10 * end, face + end * 0.40, z + 0.14)],
           r=0.016, mat='steel', seg=8, joints=False)
    # air hoses (droop)
    b.tube([(0.20 * end, face - end * 0.05, z - 0.05),
            (0.24 * end, face + end * 0.28, z - 0.24),
            (0.21 * end, face + end * 0.44, z - 0.36)],
           r=0.034, mat='rubber', seg=8, joints=True)
    b.cyl(0.055, 0.05,
          loc=(0.21 * end, face + end * 0.46, z - 0.38),
          euler=euler(math.radians(70), 0, 0), mat='steel', seg=10)


# ---------------------------------------------------------------- ladders --
def add_ladder(b: Builder, center, z1: float, width=0.42, face='y',
               mat='dark_steel', rail_r=0.018, rung_r=0.014) -> None:
    """Vertical ladder from z0 (bottom of center) to z1.  face='y' -> on an
    end wall (rungs run along X); face='x' -> on a side wall (rungs along Y).
    """
    cx, cy, z0 = center
    hw = width / 2
    if face == 'y':
        b.tube([(cx - hw, cy, z0), (cx - hw, cy, z1)], r=rail_r, mat=mat,
               seg=8, joints=False)
        b.tube([(cx + hw, cy, z0), (cx + hw, cy, z1)], r=rail_r, mat=mat,
               seg=8, joints=False)
        n = max(2, int((z1 - z0) / 0.28))
        for i in range(n + 1):
            z = z0 + (z1 - z0) * i / n
            b.tube([(cx - hw, cy, z), (cx + hw, cy, z)], r=rung_r, mat=mat,
                   seg=8, joints=False)
    else:
        b.tube([(cx, cy - hw, z0), (cx, cy - hw, z1)], r=rail_r, mat=mat,
               seg=8, joints=False)
        b.tube([(cx, cy + hw, z0), (cx, cy + hw, z1)], r=rail_r, mat=mat,
               seg=8, joints=False)
        n = max(2, int((z1 - z0) / 0.28))
        for i in range(n + 1):
            z = z0 + (z1 - z0) * i / n
            b.tube([(cx, cy - hw, z), (cx, cy + hw, z)], r=rung_r, mat=mat,
                   seg=8, joints=False)


def add_handrail(b: Builder, points, deck_z: float, r=0.022, spacing=1.4,
                 mat='dark_steel') -> None:
    """Top rail through `points` (given at rail height) + stanchions down to
    `deck_z` every `spacing` metres."""
    pts = [Vector(p) for p in points]
    b.tube(pts, r=r, mat=mat, seg=10, joints=True)
    for i in range(len(pts) - 1):
        a, p2 = pts[i], pts[i + 1]
        L = (p2 - a).length
        n = max(1, round(L / spacing))
        for k in range(n + 1):
            if i > 0 and k == 0:
                continue
            t = k / n
            p = a.lerp(p2, t)
            b.tube([(p.x, p.y, deck_z), (p.x, p.y, p.z)], r=r * 0.85,
                   mat=mat, seg=8, joints=False)


def add_grab(b: Builder, loc, face='y', w=0.28, h=0.40, mat='dark_steel') -> None:
    """Small U-shaped grab iron on a wall."""
    x, y, z = loc
    r = 0.014
    if face == 'y':
        b.tube([(x - w / 2, y, z - h / 2), (x - w / 2, y, z + h / 2),
                (x + w / 2, y, z + h / 2), (x + w / 2, y, z - h / 2)],
               r=r, mat=mat, seg=8, joints=False)
    else:
        b.tube([(x, y - w / 2, z - h / 2), (x, y - w / 2, z + h / 2),
                (x, y + w / 2, z + h / 2), (x, y + w / 2, z - h / 2)],
               r=r, mat=mat, seg=8, joints=False)


def add_steps(b: Builder, loc, n=3, width=0.50, drop=0.26, run=0.24,
              direction=-1, mat='dark_steel') -> None:
    """Open step-well: `n` treads descending from loc, offset along Y by
    `direction` each step."""
    x, y, z = loc
    for i in range(n):
        b.box((width, run, 0.045),
              loc=(x, y + direction * run * 0.5 + direction * run * i, z - drop * i),
              mat=mat, bevel=0.012)
    # stringers
    for sx in (-1, 1):
        b.box_rot((0.03, run * n + 0.1, 0.06),
                  loc=(x + sx * width / 2,
                       y + direction * run * (n - 1) * 0.5 + direction * run * 0.5,
                       z - drop * (n - 1) * 0.5),
                  euler=euler(math.atan2(drop * (n - 1), run * (n - 1)) * direction, 0, 0),
                  mat=mat, bevel=0.008)


def add_brake_wheel(b: Builder, loc, mat='dark_steel') -> None:
    """Vertical handbrake wheel (plane = XZ, facing along Y)."""
    x, y, z = loc
    R = 0.26
    pts = [(x + R * math.cos(a), y, z + R * math.sin(a))
           for a in [i * math.tau / 16 for i in range(17)]]
    b.tube(pts, r=0.020, mat=mat, seg=8, joints=False)
    for k in range(4):
        a = k * math.pi / 2 + 0.4
        b.tube([(x, y, z), (x + R * math.cos(a), y, z + R * math.sin(a))],
               r=0.014, mat=mat, seg=8, joints=False)
    b.cyl(0.05, 0.10, loc=(x, y, z), euler=euler(math.pi / 2, 0, 0),
          mat='steel', seg=12)
    # staff down to platform
    b.cyl(0.020, 0.5, loc=(x, y, z - 0.35), mat='steel', seg=8)
    b.box((0.22, 0.16, 0.14), loc=(x, y, z - 0.60), mat=mat, bevel=0.03)


def add_rivets(b: Builder, p0, p1, spacing=0.24, r=0.015, normal=(0, 1, 0),
               mat='steel') -> None:
    """Row of domed rivets from p0 to p1 along a straight run."""
    a, e = Vector(p0), Vector(p1)
    d = e - a
    L = d.length
    if L < 1e-6:
        return
    n = max(2, int(L / spacing))
    nrm = Vector(normal)
    quat = nrm.to_track_quat('Z', 'Y')
    rot = quat.to_euler()
    for i in range(n + 1):
        p = a + d * (i / n)
        b.cyl(r, 0.014, loc=p + nrm * 0.004, euler=rot, mat=mat, seg=8)
