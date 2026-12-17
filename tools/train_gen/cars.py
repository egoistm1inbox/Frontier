"""Procedural car builders.  Every car is parametric + seeded.

Layout: length along Y (+Y = front), width along X, railhead at z=0.
Each builder returns a dict: root empty, mesh objects (for baking), and
metadata (dimensions, coupler snap distance, node naming).
"""
from __future__ import annotations

import math
import random

from . import components as C
from .materials import PAINT, palette_pick
from .mesh_utils import Builder, euler, new_empty

CAR_TYPES = ("locomotive", "boxcar", "tankcar", "flatcar", "hopper",
             "passenger", "caboose")


class CarOpts:
    def __init__(self, broken_windows: float = 0.0, charred: bool = False,
                 cargo: str | None = None):
        self.broken_windows = broken_windows   # probability per window
        self.charred = charred
        self.cargo = cargo                     # 'pipes' | 'crates' | None


def _paint(rng: random.Random, opts: CarOpts, prefer=None) -> str:
    if opts.charred:
        return "soot"
    return palette_pick(rng, prefer)


# ------------------------------------------------------------- shared bits --
def _underframe(b: Builder, half: float, width: float, deck_z: float,
                sill_h=0.30) -> None:
    """Center sill + side sills + cross members (deck top at deck_z)."""
    L = half * 2
    b.box((0.38, L - 1.0, sill_h), loc=(0, 0, deck_z - sill_h / 2),
          mat='struct', bevel=0.02)
    for sx in (-1, 1):
        b.box((0.15, L, sill_h + 0.04),
              loc=(sx * (width / 2 - 0.08), 0, deck_z - (sill_h + 0.04) / 2),
              mat='struct', bevel=0.02)
    n = max(4, int(L / 1.4))
    for i in range(n):
        y = -half + 0.8 + (L - 1.6) * i / (n - 1)
        b.box((width - 0.4, 0.15, sill_h - 0.05),
              loc=(0, y, deck_z - sill_h / 2), mat='struct', bevel=0.015)


def _corners(b: Builder, half: float, width: float, deck_z: float) -> None:
    """Stirrup steps + corner grab irons on all four corners."""
    for sy in (-1, 1):
        for sx in (-1, 1):
            # stirrup step under the end corner
            b.box((0.30, 0.16, 0.05),
                  loc=(sx * (width / 2 - 0.22), sy * (half + 0.03),
                       deck_z - 0.42), mat='dark_steel', bevel=0.012)
            b.box((0.03, 0.18, 0.40),
                  loc=(sx * (width / 2 - 0.06), sy * (half - 0.12),
                       deck_z - 0.24), mat='dark_steel', bevel=0.01)
            # grab iron on the end wall
            C.add_grab(b, (sx * (width / 2 - 0.30), sy * (half + 0.05),
                           deck_z + 0.9), face='y', w=0.24, h=0.5)


def _window(b: Builder, loc, size, face, mat_glass, mat_frame,
            broken: bool, rng: random.Random, opts: CarOpts) -> None:
    """Recessed window: dark frame ring + glass (or broken/omitted pane)."""
    x, y, z = loc
    w, t, h = size  # width along wall, thickness, height
    if opts.broken_windows > 0 and rng.random() < opts.broken_windows:
        mat_glass = 'glass_broken'
        if rng.random() < 0.35:
            # fully missing pane: dark hole only (interior shell shows)
            _wall_recess(b, loc, size, face)
            return
    if face == 'x':
        b.box((t, w, h), loc=(x, y, z), mat=mat_glass, bevel=0.006)
        for dy in (-w / 2 - 0.04, w / 2 + 0.04):
            b.box((t + 0.02, 0.08, h + 0.16), loc=(x, y + dy, z),
                  mat=mat_frame, bevel=0.012)
        for dz in (-h / 2 - 0.05, h / 2 + 0.05):
            b.box((t + 0.02, w + 0.16, 0.09), loc=(x, y, z + dz),
                  mat=mat_frame, bevel=0.012)
    else:
        b.box((w, t, h), loc=(x, y, z), mat=mat_glass, bevel=0.006)
        for dx in (-w / 2 - 0.04, w / 2 + 0.04):
            b.box((0.08, t + 0.02, h + 0.16), loc=(x + dx, y, z),
                  mat=mat_frame, bevel=0.012)
        for dz in (-h / 2 - 0.05, h / 2 + 0.05):
            b.box((w + 0.16, t + 0.02, 0.09), loc=(x, y, z + dz),
                  mat=mat_frame, bevel=0.012)


def _wall_recess(b: Builder, loc, size, face) -> None:
    x, y, z = loc
    w, t, h = size
    if face == 'x':
        b.box((0.05, w, h), loc=(x, y, z), mat='interior', bevel=0.004)
    else:
        b.box((w, 0.05, h), loc=(x, y, z), mat='interior', bevel=0.004)


def _add_bogies(root, wheelbase: float, y_positions, tag_prefix="truck"):
    """Create truck empties + frame meshes + wheelset objects."""
    from .components import add_truck, add_wheelset
    objects = []
    for idx, yc in enumerate(y_positions):
        tag = f"{tag_prefix}_{'F' if idx == 0 else 'R'}"
        empty = new_empty(tag, (0, yc, C.AXLE_Z), parent=root)
        tb = Builder()
        add_truck(tb, wheelbase=wheelbase)
        frame = tb.to_object(f"{tag}_frame")
        frame.parent = empty
        objects.append(frame)
        for wi, wy in enumerate((-wheelbase / 2, wheelbase / 2)):
            wb = Builder()
            add_wheelset(wb, wy)
            ws = wb.to_object(f"{tag}_axle{wi + 1}")
            ws.parent = empty
            ws.location = (0, wy, 0)
            objects.append(ws)
    return objects


def _common_meta(car_type, seed, half, width, height, opts) -> dict:
    return {
        "car_type": car_type,
        "seed": seed,
        "length_m": round(half * 2, 3),
        "width_m": round(width, 3),
        "height_m": round(height, 3),
        "coupler_snap_m": round(half + C.COUPLER_SNAP, 3),
        "charred": bool(opts.charred),
    }


# ============================================================ locomotive ===
def _build_locomotive(rng, opts) -> dict:
    half = 9.8
    W = 3.05
    deck = 1.30
    hood_w = 2.45
    paint = _paint(rng, opts,
                   prefer=['oxide_red', 'mustard', 'olive', 'railway_blue',
                           'safety_orange', 'grey_green'])
    trim = _paint(rng, opts, prefer=['bone', 'cream', 'grey_green'])
    body = Builder()

    # ---- frame + pilots
    body.box((2.85, half * 2 - 0.4, 0.30), loc=(0, 0, deck - 0.15),
             mat='struct', bevel=0.03)
    for sx in (-1, 1):
        body.box((0.16, half * 2, 0.34), loc=(sx * 1.46, 0, deck - 0.19),
                 mat='struct', bevel=0.02)
    for end, rot in ((1, math.radians(24)), (-1, math.radians(-24))):
        # snow plow / pilot
        body.box_rot((2.85, 0.6, 0.8), loc=(0, end * 9.5, 0.72),
                     euler=euler(rot, 0, 0), mat='struct', bevel=0.04)
        body.box((2.9, 0.3, 0.16), loc=(0, end * 9.62, 1.24),
                 mat='struct', bevel=0.03)
        # ditch lights
        for sx in (-1, 1):
            body.cyl(0.10, 0.12, loc=(sx * 0.95, end * 9.72, 1.05),
                     euler=euler(math.pi / 2, 0, 0), mat='lamp', seg=12)
            body.box((0.16, 0.10, 0.16), loc=(sx * 0.95, end * 9.62, 1.05),
                     mat='dark_steel', bevel=0.02)
        # uncoupling lever
        body.tube([(0.5 * end, end * 9.35, 1.34), (0.1 * end, end * 9.7, 1.34)],
                  r=0.018, mat='steel', seg=8, joints=False)

    # ---- short nose
    nose_half0, nose_half1 = 7.1, 9.6
    body.box((hood_w, nose_half1 - nose_half0, 1.75),
             loc=(0, (nose_half0 + nose_half1) / 2, deck + 1.75 / 2),
             mat=paint, bevel=0.05)
    # nose top walkway lip + grab irons on face
    body.box((hood_w - 0.1, nose_half1 - nose_half0 - 0.1, 0.06),
             loc=(0, (nose_half0 + nose_half1) / 2, deck + 1.78),
             mat='dark_steel', bevel=0.015)
    for sx in (-1, 1):
        C.add_grab(body, (sx * 0.7, nose_half1 + 0.03, 2.2), face='y',
                   w=0.3, h=0.7)
    # headlights + number boards on nose face
    body.box((0.36, 0.14, 0.32), loc=(0, nose_half1 + 0.05, 2.6),
             mat='dark_steel', bevel=0.03)
    body.cyl(0.12, 0.08, loc=(0, nose_half1 + 0.11, 2.6),
             euler=euler(math.pi / 2, 0, 0), mat='lamp', seg=14)
    for sx in (-1, 1):
        body.box((0.5, 0.12, 0.22), loc=(sx * 0.62, nose_half1 + 0.03, 3.02),
                 mat='dark_steel', bevel=0.025)
        body.box((0.4, 0.05, 0.14), loc=(sx * 0.62, nose_half1 + 0.09, 3.02),
                 mat='lamp', bevel=0.01)

    # ---- cab
    cab0, cab1 = 4.0, 7.1
    body.box((W, cab1 - cab0, 2.88), loc=(0, (cab0 + cab1) / 2, deck + 1.44),
             mat=paint, bevel=0.05)
    # front window band (2 panes)
    _window(body, (0, cab1 + 0.02, 3.72), (2.7, 0.07, 0.66), 'y',
            'glass', trim, opts.broken_windows, rng, opts)
    # side windows + doors
    for sx in (-1, 1):
        face_x = sx * (W / 2 + 0.02)
        _window(body, (face_x, 6.35, 3.72), (1.3, 0.07, 0.66), 'x',
                'glass', trim, opts.broken_windows, rng, opts)
        # cab door
        body.box((0.07, 0.95, 2.1), loc=(sx * (W / 2 + 0.02), 4.7, 2.35),
                 mat=paint, bevel=0.02)
        body.box((0.08, 0.6, 0.55), loc=(sx * (W / 2 + 0.03), 4.7, 3.5),
                 mat='glass', bevel=0.01)
        body.cyl(0.02, 0.1, loc=(sx * (W / 2 + 0.07), 4.35, 2.4),
                 euler=euler(0, math.pi / 2, 0), mat='steel', seg=8)
        # door steps
        C.add_steps(body, (sx * (W / 2 + 0.10), 4.55, 1.16), n=3, width=0.5,
                    drop=0.26, run=0.22, direction=-1)
    # cab roof
    body.arc_roof(cab1 - cab0, W - 0.06, 0.14, deck + 2.88 + 0.01,
                  mat=paint, segs=8, yc=(cab0 + cab1) / 2)
    # horns + antenna
    for i, hx in enumerate((-0.18, 0.0, 0.18)):
        body.cyl(0.05, 0.36, loc=(hx, 5.35 + abs(hx), 4.44),
                 euler=euler(math.radians(-78), 0, 0), mat='brass' if i == 1
                 else 'dark_steel', seg=10, r2=0.085)
    body.cyl(0.012, 0.5, loc=(0.6, 4.6, 4.55), mat='dark_steel', seg=6)

    # ---- long hood
    hood0, hood1 = -9.5, 4.0
    hood_len = hood1 - hood0
    body.box((hood_w, hood_len, 2.32), loc=(0, (hood0 + hood1) / 2,
                                            deck + 1.16), mat=paint,
             bevel=0.05)
    body.arc_roof(hood_len, hood_w - 0.06, 0.09, deck + 2.32 + 0.01,
                  mat=paint, segs=8, yc=(hood0 + hood1) / 2)
    # hood door panels + louvres
    n_panels = int(hood_len / 1.35)
    for i in range(n_panels):
        y = hood0 + 0.7 + i * 1.35
        for sx in (-1, 1):
            body.box((0.04, 1.2, 1.85), loc=(sx * (hood_w / 2 + 0.01), y,
                                             deck + 1.05), mat=paint,
                     bevel=0.012)
            if i % 3 == 1:
                for k in range(3):
                    body.box((0.05, 0.5, 0.07),
                             loc=(sx * (hood_w / 2 + 0.03), y,
                                  deck + 1.5 + k * 0.14), mat='dark_steel',
                             bevel=0.01)
    # radiator grilles at rear + slats
    for sx in (-1, 1):
        body.box((0.05, 2.1, 1.6), loc=(sx * (hood_w / 2 + 0.015), -8.1,
                                        deck + 1.35), mat='soot', bevel=0.01)
        for k in range(12):
            body.box((0.07, 2.0, 0.055),
                     loc=(sx * (hood_w / 2 + 0.04), -8.1,
                          deck + 0.65 + k * 0.13), mat='dark_steel', bevel=0.008)
    # dynamic brake blister
    for sx in (-1, 1):
        body.box_rot((0.22, 1.7, 0.6),
                     loc=(sx * (hood_w / 2 + 0.07), 1.3, deck + 2.1),
                     euler=euler(0, math.radians(-14 * sx), 0), mat=paint,
                     bevel=0.05)
    # exhaust stack
    body.cyl(0.19, 0.34, loc=(0, 2.5, deck + 2.5), mat='dark_steel', seg=14,
             bevel=0.02)
    body.cyl(0.14, 0.12, loc=(0, 2.5, deck + 2.68), mat='soot', seg=14)
    # radiator fans (2x2)
    for fy in (-8.6, -7.3):
        for fx in (-0.58, 0.58):
            body.cyl(0.54, 0.14, loc=(fx, fy, deck + 2.36), mat='dark_steel',
                     seg=20, bevel=0.02)
            body.cyl(0.46, 0.06, loc=(fx, fy, deck + 2.44), mat='soot', seg=20)
            for k in range(4):
                body.box_rot((0.8, 0.07, 0.02),
                             loc=(fx, fy, deck + 2.46),
                             euler=euler(0, 0, k * math.pi / 4 + 0.3),
                             mat='dark_steel', bevel=0.004)
    # rear headlight + grab irons
    body.box((0.3, 0.14, 0.26), loc=(0, hood0 - 0.06, deck + 1.9),
             mat='dark_steel', bevel=0.03)
    body.cyl(0.1, 0.08, loc=(0, hood0 - 0.12, deck + 1.9),
             euler=euler(math.pi / 2, 0, 0), mat='lamp', seg=12)

    # ---- walkways + handrails
    for sx in (-1, 1):
        wx = sx * 1.37
        # walkway decks beside hood and nose
        body.box((0.26, hood_len - 0.4, 0.05), loc=(wx, (hood0 + hood1) / 2,
                                                    deck + 0.02),
                 mat='dark_steel', bevel=0.01)
        body.box((0.26, nose_half1 - nose_half0 - 0.3, 0.05),
                 loc=(wx, (nose_half0 + nose_half1) / 2, deck + 0.02),
                 mat='dark_steel', bevel=0.01)
        # hood-side handrail (deck-level walkway, rail 1.05 above)
        C.add_handrail(body, [(sx * 1.5, hood0 + 0.3, deck + 1.05),
                              (sx * 1.5, hood1 - 0.2, deck + 1.05)],
                       deck_z=deck, r=0.022, spacing=1.5)
        C.add_handrail(body, [(sx * 1.5, nose_half0 + 0.3, deck + 1.05),
                              (sx * 1.5, nose_half1 - 0.15, deck + 1.05)],
                       deck_z=deck, r=0.022, spacing=1.4)
    # front + rear cross rails
    C.add_handrail(body, [(-1.5, 9.45, deck + 1.05),
                          (1.5, 9.45, deck + 1.05)], deck_z=deck, spacing=1.4)
    C.add_handrail(body, [(-1.5, -9.35, deck + 1.05),
                          (1.5, -9.35, deck + 1.05)], deck_z=deck, spacing=1.4)
    # rear corner steps
    for sx in (-1, 1):
        C.add_steps(body, (sx * 1.5, -9.1, 1.16), n=3, width=0.5,
                    drop=0.26, run=0.22, direction=-1)
        C.add_steps(body, (sx * 1.5, 9.3, 1.16), n=3, width=0.5,
                    drop=0.26, run=0.22, direction=1)

    # ---- underframe equipment
    body.box((2.3, 3.2, 0.72), loc=(0, -2.6, 0.80), mat='dark_steel',
             bevel=0.14)                       # fuel tank
    body.cyl(0.14, 0.1, loc=(0.5, -2.6, 1.18), mat='steel', seg=12)
    for sx in (-1, 1):
        body.cyl(0.27, 2.0, loc=(sx * 0.7, 2.2, 0.78),
                 euler=euler(math.pi / 2, 0, 0), mat='dark_steel', seg=14,
                 bevel=0.03)
    body.box((1.2, 1.6, 0.55), loc=(0, 3.6, 0.87), mat='dark_steel',
             bevel=0.04)                       # battery box
    # air hoses under pilots
    for end in (1, -1):
        for sx in (-1, 1):
            body.tube([(sx * 0.35, end * 9.3, 0.9),
                       (sx * 0.4, end * 9.6, 0.6),
                       (sx * 0.38, end * 9.75, 0.45)], r=0.032,
                      mat='rubber', seg=8)

    # ---- couplers
    C.add_coupler(body, +1, half)
    C.add_coupler(body, -1, half)

    root = new_empty("car_root", (0, 0, 0))
    body_obj = body.to_object("body")
    body_obj.parent = root
    objects = [body_obj]
    objects += _add_bogies(root, wheelbase=3.0, y_positions=(6.15, -6.15))
    height = deck + 2.88 + 0.14 + 0.5
    meta = _common_meta("locomotive", 0, half, W, 4.75, opts)
    meta["paint"] = paint
    return {"root": root, "objects": objects, "meta": meta,
            "half": half, "width": W, "height": 4.75}


# ================================================================ boxcar ===
def _build_boxcar(rng, opts) -> dict:
    half = rng.uniform(7.8, 8.6)
    W = 3.02
    floor = 1.14
    wall_h = rng.uniform(2.7, 2.95)
    top = floor + wall_h
    rise = 0.16
    paint = _paint(rng, opts,
                   prefer=['boxcar_brown', 'oxide_red', 'grey_green',
                           'cargo_blue', 'olive', 'maroon', 'bone'])
    b = Builder()
    L = half * 2
    wall_x = W / 2 - 0.05

    _underframe(b, half, W, floor)
    # side walls + vertical ribs
    for sx in (-1, 1):
        b.box((0.07, L, wall_h), loc=(sx * wall_x, 0, floor + wall_h / 2),
              mat=paint, bevel=0.02)
        door_y = 0.7 * sx          # doors offset to opposite sides
        n_ribs = int(L / 0.44)
        for i in range(n_ribs):
            y = -half + 0.3 + (L - 0.6) * i / (n_ribs - 1)
            if abs(y - door_y) < 1.45:
                continue
            b.box((0.06, 0.13, wall_h - 0.1),
                  loc=(sx * (wall_x + 0.045), y, floor + wall_h / 2),
                  mat=paint, bevel=0.012)
        # door + track
        b.box((0.08, 2.6, wall_h - 0.12),
              loc=(sx * (wall_x + 0.04), door_y, floor + (wall_h - 0.12) / 2
                   + 0.02), mat=paint, bevel=0.02)
        b.box((0.11, 2.8, 0.1), loc=(sx * (wall_x + 0.03), door_y, top - 0.06),
              mat='dark_steel', bevel=0.02)
        b.box((0.11, 2.8, 0.07), loc=(sx * (wall_x + 0.03), door_y, floor + 0.05),
              mat='dark_steel', bevel=0.015)
        # door handle
        b.tube([(sx * (wall_x + 0.1), door_y - 1.1, floor + 1.5),
                (sx * (wall_x + 0.1), door_y - 1.1, floor + 1.9)],
               r=0.016, mat='steel', seg=8, joints=False)
        # placard boards
        for py in (-half + 1.4, half - 1.4):
            b.box((0.05, 0.55, 0.42), loc=(sx * (wall_x + 0.05), py,
                                           floor + wall_h - 0.55),
                  mat='dark_steel', bevel=0.015)

    # end walls + horizontal corrugation
    for sy in (-1, 1):
        ey = sy * (half - 0.035)
        b.box((W - 0.1, 0.07, wall_h), loc=(0, ey, floor + wall_h / 2),
              mat=paint, bevel=0.02)
        rows = int(wall_h / 0.34)
        for i in range(rows):
            z = floor + 0.2 + (wall_h - 0.4) * i / (rows - 1)
            b.box((W - 0.16, 0.05, 0.11), loc=(0, ey + sy * 0.045, z),
                  mat=paint, bevel=0.012)
        # end ladders (both corners)
        for sx in (-1, 1):
            C.add_ladder(b, (sx * 1.1, sy * (half + 0.045), floor + 0.25),
                         top - 0.05, width=0.4, face='y')
            C.add_grab(b, (sx * 1.1, sy * (half + 0.05), floor + 1.1),
                       face='y', w=0.26, h=0.45)

    # roof
    b.arc_roof(L, W - 0.08, rise, top + 0.01, mat=paint, segs=10,
               ribs=0.44, rib_mat=paint)
    # roof walk
    b.box((0.55, L - 2.0, 0.05), loc=(0, 0, top + rise + 0.05),
          mat='wood_dark', bevel=0.012)
    for sx in (-1, 1):
        b.tube([(sx * 0.28, -(L - 2.0) / 2, top + rise + 0.09),
                (sx * 0.28, (L - 2.0) / 2, top + rise + 0.09)],
               r=0.016, mat='dark_steel', seg=8, joints=False)

    # brake platform + wheel (B end)
    b.box((1.0, 0.5, 0.06), loc=(0.85, -half - 0.2, top + 0.06),
          mat='dark_steel', bevel=0.015)
    C.add_brake_wheel(b, (0.85, -half - 0.34, top + 0.55))
    C.add_handrail(b, [(-0.4, -half - 0.42, top + 0.75),
                       (1.3, -half - 0.42, top + 0.75)],
                   deck_z=top + 0.06, spacing=1.0)

    # underframe gear
    b.cyl(0.2, 0.5, loc=(0, -2.0, 0.85), euler=euler(math.pi / 2, 0, 0),
          mat='dark_steel', seg=12, bevel=0.02)
    for sx in (-1, 1):
        b.cyl(0.24, 1.6, loc=(sx * 0.5, 1.6, 0.8),
              euler=euler(math.pi / 2, 0, 0), mat='dark_steel', seg=12,
              bevel=0.03)

    _corners(b, half, W, floor)
    C.add_coupler(b, +1, half)
    C.add_coupler(b, -1, half)

    root = new_empty("car_root", (0, 0, 0))
    obj = b.to_object("body")
    obj.parent = root
    height = top + rise + 0.14
    meta = _common_meta("boxcar", 0, half, W, height, opts)
    objects = [obj]
    objects += _add_bogies(root, 1.85, (half - 1.75, -(half - 1.75)))
    meta["paint"] = paint
    return {"root": root, "objects": objects, "meta": meta,
            "half": half, "width": W, "height": height}


# ================================================================ tankcar ==
def _build_tankcar(rng, opts) -> dict:
    half = 6.9
    W = 2.85
    r = 1.34
    tank_z = 2.80
    paint = _paint(rng, opts,
                   prefer=['oxide_red', 'bone', 'maroon', 'grey_green',
                           'cargo_blue', 'mustard'])
    b = Builder()
    tank_len = 11.8

    # frame + saddles
    _underframe(b, half, 2.6, 1.15, sill_h=0.28)
    for sy in (-1, 1):
        b.box((2.4, 0.8, 0.62), loc=(0, sy * 3.6, 1.46), mat='struct',
              bevel=0.05)
        for sx in (-1, 1):
            b.box_rot((0.06, 0.9, 0.55),
                      loc=(sx * 1.0, sy * 3.6, 1.75),
                      euler=euler(0, math.radians(28 * sx), 0),
                      mat='struct', bevel=0.02)

    # tank shell + dished ends
    b.cyl(r, tank_len, loc=(0, 0, tank_z), euler=euler(-math.pi / 2, 0, 0),
          mat=paint, seg=36, bevel=0.04)
    for sy in (-1, 1):
        b.ico(r, loc=(0, sy * tank_len / 2, tank_z), mat=paint, subdiv=2,
              scale=(1.0, 0.36, 1.0))
    # bands
    for yy in (-4.6, -2.3, 0.0, 2.3, 4.6):
        b.cyl(r + 0.035, 0.1, loc=(0, yy, tank_z),
              euler=euler(math.pi / 2, 0, 0), mat='dark_steel', seg=36)

    # dome + manway + bolts
    b.cyl(0.5, 0.36, loc=(0, 0, tank_z + r + 0.16), mat=paint, seg=24,
          bevel=0.03)
    b.cyl(0.3, 0.1, loc=(0, 0, tank_z + r + 0.37), mat='dark_steel', seg=20,
          bevel=0.015)
    for k in range(8):
        a = k * math.tau / 8
        b.cyl(0.026, 0.07, loc=(0.34 * math.cos(a), 0.34 * math.sin(a),
                                tank_z + r + 0.4), mat='steel', seg=8)
    b.tube([(-0.15, -0.2, tank_z + r + 0.44), (-0.15, -0.35, tank_z + r + 0.5),
            (0.15, -0.35, tank_z + r + 0.5), (0.15, -0.2, tank_z + r + 0.44)],
           r=0.02, mat='steel', seg=8, joints=False)
    # safety valve
    b.cyl(0.07, 0.16, loc=(0.3, 0.25, tank_z + r + 0.42), mat='brass', seg=10)

    # dome safety railing
    rail_r, rail_z = 0.85, tank_z + r + 0.82
    ring = [(rail_r * math.cos(k * math.tau / 10),
             rail_r * math.sin(k * math.tau / 10), rail_z)
            for k in range(11)]
    b.tube(ring, r=0.02, mat='dark_steel', seg=8, joints=False)
    for k in range(10):
        a = k * math.tau / 10
        px, py = rail_r * math.cos(a), rail_r * math.sin(a)
        surf = tank_z + math.sqrt(max(0.01, r * r - rail_r * rail_r))
        b.tube([(px, py, surf), (px, py, rail_z)], r=0.017,
               mat='dark_steel', seg=8, joints=False)

    # top walkways + handrails
    for sy in (-1, 1):
        wy = sy * 3.1
        b.box((0.5, 3.6, 0.05), loc=(0, wy, tank_z + r + 0.02),
              mat='dark_steel', bevel=0.012)
        hx = -0.33 * sy
        pts = [(hx, wy - 1.7, tank_z + r + 0.62), (hx, wy + 1.7,
               tank_z + r + 0.62)]
        C.add_handrail(b, pts, deck_z=tank_z + r + 0.02, spacing=1.2)

    # curved side ladder
    lz = [1.62 + i * 0.29 for i in range(9)]
    for side_y in (-5.3,):
        rails = { -1: [], 1: [] }
        for z in lz:
            xs = math.sqrt(max(0.04, r * r - (z - tank_z) ** 2)) + 0.05
            b.tube([(xs, side_y - 0.22, z), (xs, side_y + 0.22, z)],
                   r=0.014, mat='dark_steel', seg=8, joints=False)
            rails[-1].append((xs, side_y - 0.24, z))
            rails[1].append((xs, side_y + 0.24, z))
        for k in (-1, 1):
            b.tube(rails[k], r=0.018, mat='dark_steel', seg=8, joints=False)

    # bottom outlet
    b.box((0.5, 0.65, 0.42), loc=(0, 0, 1.24), mat='dark_steel', bevel=0.05)
    b.cyl(0.1, 0.4, loc=(0, 0, 1.0), mat='dark_steel', seg=12)
    b.cyl(0.13, 0.05, loc=(0, 0, 0.79), mat='steel', seg=14)

    # end platform + handbrake
    b.box((1.3, 0.6, 0.06), loc=(0, half - 0.25, 1.17), mat='dark_steel',
          bevel=0.015)
    C.add_brake_wheel(b, (0.45, half - 0.35, 1.78))
    C.add_handrail(b, [(-0.6, half - 0.5, 2.1), (0.6, half - 0.5, 2.1)],
                   deck_z=1.2, spacing=1.0)
    # placards (diamond)
    for sx in (-1, 1):
        b.box_rot((0.05, 0.42, 0.42),
                  loc=(sx * (r - 0.01), -2.0, 2.55),
                  euler=euler(math.radians(45), 0, 0), mat='dark_steel',
                  bevel=0.015)
        b.box((0.05, 0.26, 0.26), loc=(sx * (r + 0.02), -2.0, 2.55),
              mat='paint_bone' if not opts.charred else 'soot', bevel=0.01)

    C.add_coupler(b, +1, half)
    C.add_coupler(b, -1, half)

    root = new_empty("car_root", (0, 0, 0))
    obj = b.to_object("body")
    obj.parent = root
    height = tank_z + r + 0.85
    meta = _common_meta("tankcar", 0, half, W, height, opts)
    objects = [obj]
    objects += _add_bogies(root, 1.85, (half - 1.35, -(half - 1.35)))
    meta["paint"] = paint
    return {"root": root, "objects": objects, "meta": meta,
            "half": half, "width": W, "height": height}


# ================================================================ flatcar ==
def _build_flatcar(rng, opts) -> dict:
    half = 7.7
    W = 3.05
    deck = 1.15
    paint = _paint(rng, opts, prefer=['oxide_red', 'olive', 'grey_green',
                                     'cargo_blue', 'mustard'])
    b = Builder()
    L = half * 2
    cargo = opts.cargo or rng.choice([None, None, 'pipes', 'crates'])

    _underframe(b, half, W, deck, sill_h=0.34)
    # side sills (heavier on flats)
    for sx in (-1, 1):
        b.box((0.17, L, 0.36), loc=(sx * (W / 2 - 0.09), 0, deck - 0.18),
              mat=paint, bevel=0.025)
        b.box((0.2, L, 0.06), loc=(sx * (W / 2 - 0.09), 0, deck + 0.01),
              mat=paint, bevel=0.015)
    # deck planks (transverse)
    n_planks = int(L / 0.31)
    for i in range(n_planks):
        y = -half + 0.16 + (L - 0.32) * i / (n_planks - 1)
        b.box((W - 0.3, 0.27, 0.07), loc=(0, y, deck + 0.035), mat='wood',
              bevel=0.012)
    # stake pockets
    n_pk = int(L / 1.15)
    for sx in (-1, 1):
        for i in range(n_pk):
            y = -half + 0.6 + (L - 1.2) * i / (n_pk - 1)
            b.box((0.08, 0.16, 0.26), loc=(sx * (W / 2 + 0.01), y, deck - 0.05),
                  mat='struct', bevel=0.015)
    # end ratchet / brake
    b.box((1.0, 0.45, 0.06), loc=(0.9, -half - 0.18, deck + 0.04),
          mat='dark_steel', bevel=0.015)
    C.add_brake_wheel(b, (0.9, -half - 0.3, deck + 0.5))

    # ---- cargo variants
    if cargo == 'pipes':
        # dunnage
        for yy in (-3.2, 0, 3.2):
            b.box((2.6, 0.2, 0.18), loc=(0, yy, deck + 0.16), mat='wood_dark',
                  bevel=0.02)
        for row in range(3):
            z = deck + 0.32 + row * 0.45
            count = 3 if row < 2 else 2
            xs = [(-0.5, 0, 0.5) if count == 3 else (-0.26, 0.26)][0]
            for x in xs:
                b.cyl(0.23, 9.0, loc=(x, 0, z),
                      euler=euler(math.pi / 2, 0, 0), mat='rust', seg=14,
                      bevel=0.02)
        # tie-down straps
        for yy in (-3.2, 0, 3.2):
            b.box((1.9, 0.05, 0.03), loc=(0, yy, deck + 1.55), mat='steel',
                  bevel=0.005)
    elif cargo == 'crates':
        for sx in (-1, 1):
            for sy in (-1, 1):
                b.box((1.3, 1.9, 1.4), loc=(sx * 0.72, sy * 2.6,
                                            deck + 0.77), mat='wood',
                      bevel=0.04)
                for dz in (-0.5, 0.0, 0.5):
                    b.box((1.34, 1.94, 0.07), loc=(sx * 0.72, sy * 2.6,
                                                   deck + 0.77 + dz),
                          mat='wood_dark', bevel=0.012)
        b.ico(1.4, loc=(0, 2.6, deck + 1.6), mat='paint_olive', subdiv=2,
              scale=(1.15, 1.5, 0.55))

    _corners(b, half, W, deck)
    C.add_coupler(b, +1, half)
    C.add_coupler(b, -1, half)

    root = new_empty("car_root", (0, 0, 0))
    obj = b.to_object("body")
    obj.parent = root
    height = deck + (1.75 if cargo == 'pipes' else
                     (2.4 if cargo == 'crates' else 0.2))
    meta = _common_meta("flatcar", 0, half, W, height, opts)
    objects = [obj]
    objects += _add_bogies(root, 1.85, (half - 1.7, -(half - 1.7)))
    meta["paint"] = paint
    meta["cargo"] = cargo or "empty"
    return {"root": root, "objects": objects, "meta": meta,
            "half": half, "width": W, "height": height}


# ================================================================= hopper ==
def _build_hopper(rng, opts) -> dict:
    half = 7.3
    W = 3.05
    floor = 1.15
    paint = _paint(rng, opts, prefer=['grey_green', 'oxide_red', 'olive',
                                     'boxcar_brown', 'cargo_blue'])
    b = Builder()
    L = half * 2
    wall_xc = 1.24
    wall_ang = math.radians(14)

    _underframe(b, half, W, floor, sill_h=0.34)
    for sx in (-1, 1):
        b.box((0.17, L, 0.36), loc=(sx * (W / 2 - 0.09), 0, floor - 0.18),
              mat=paint, bevel=0.025)

    # sloped side walls + liners
    for sx in (-1, 1):
        b.box_rot((0.07, L - 0.6, 2.06),
                  loc=(sx * wall_xc, 0, 2.35),
                  euler=euler(0, sx * wall_ang, 0), mat=paint, bevel=0.025)
        b.box_rot((0.03, L - 0.7, 1.9),
                  loc=(sx * (wall_xc - 0.06), 0, 2.35),
                  euler=euler(0, sx * wall_ang, 0), mat='rust', bevel=0.01)
        # top rail
        b.box((0.15, L - 0.5, 0.11), loc=(sx * 1.47, 0, 3.40), mat='struct',
              bevel=0.02)
        # exterior ribs
        n = int((L - 1.4) / 0.95)
        for i in range(n):
            y = -(L - 1.4) / 2 + (L - 1.4) * i / (n - 1)
            b.box_rot((0.06, 0.15, 1.98),
                      loc=(sx * (wall_xc + 0.05), y, 2.35),
                      euler=euler(0, sx * wall_ang, 0), mat='struct',
                      bevel=0.012)

    # sloped end walls
    end_ang = math.radians(36)
    for sy in (-1, 1):
        b.box_rot((W - 0.15, 0.07, 2.6), loc=(0, sy * 6.55, 2.35),
                  euler=euler(-sy * end_ang, 0, 0), mat=paint, bevel=0.03)
        b.box((W - 0.2, 0.14, 0.11), loc=(0, sy * 7.28, 3.40), mat='struct',
              bevel=0.02)
        n = 4
        for i in range(n):
            x = -1.05 + 2.1 * i / (n - 1)
            b.box_rot((0.15, 0.06, 2.4), loc=(x, sy * 6.58, 2.35),
                      euler=euler(-sy * end_ang, 0, 0), mat='struct',
                      bevel=0.012)
        # end grabs
        for sx in (-1, 1):
            C.add_grab(b, (sx * 1.1, sy * (7.32), 2.6), face='y', w=0.3, h=0.6)

    # interior V floor
    for sx in (-1, 1):
        b.box_rot((1.4, L - 1.2, 0.08), loc=(sx * 0.5, 0, 1.62),
                  euler=euler(0, -sx * math.radians(33), 0), mat='rust',
                  bevel=0.015)
    b.box((0.5, L - 1.2, 0.07), loc=(0, 0, 1.27), mat='rust', bevel=0.015)
    # interior brace rods
    for yy in (-3.4, 3.4):
        b.tube([(-1.35, yy, 3.3), (1.35, yy, 3.3)], r=0.02, mat='steel',
               seg=8, joints=False)

    # discharge chutes
    for yy in (-2.4, 2.4):
        b.box((1.7, 1.5, 0.6), loc=(0, yy, 0.85), mat='struct', bevel=0.06)
        b.box((1.6, 1.4, 0.06), loc=(0, yy, 0.56), mat='dark_steel',
              bevel=0.015)
        b.tube([(0.85, yy, 0.8), (1.3, yy, 1.1)], r=0.02, mat='steel',
               seg=8, joints=False)

    # brake platform + wheel
    b.box((1.0, 0.5, 0.06), loc=(0.85, -half - 0.15, floor + 0.05),
          mat='dark_steel', bevel=0.015)
    C.add_brake_wheel(b, (0.85, -half - 0.28, floor + 0.55))
    C.add_handrail(b, [(-0.4, -half - 0.38, floor + 0.85),
                       (1.3, -half - 0.38, floor + 0.85)],
                   deck_z=floor + 0.05, spacing=1.0)

    _corners(b, half, W, floor)
    C.add_coupler(b, +1, half)
    C.add_coupler(b, -1, half)

    root = new_empty("car_root", (0, 0, 0))
    obj = b.to_object("body")
    obj.parent = root
    height = 3.5
    meta = _common_meta("hopper", 0, half, W, height, opts)
    objects = [obj]
    objects += _add_bogies(root, 1.85, (half - 1.7, -(half - 1.7)))
    meta["paint"] = paint
    return {"root": root, "objects": objects, "meta": meta,
            "half": half, "width": W, "height": height}


# ============================================================== passenger ==
def _build_passenger(rng, opts) -> dict:
    half = 8.45
    body_half = 8.2
    W = 3.1
    floor = 1.25
    wall_top = 3.75
    paint = _paint(rng, opts, prefer=['bone', 'cream', 'railway_blue',
                                     'maroon', 'grey_green'])
    trim = _paint(rng, opts, prefer=['grey_green', 'maroon', 'railway_blue',
                                     'oxide_red'])
    b = Builder()

    _underframe(b, half, W, floor, sill_h=0.26)
    # body shell
    b.box((W, body_half * 2, wall_top - floor),
          loc=(0, 0, floor + (wall_top - floor) / 2), mat=paint, bevel=0.04)
    # interior shell (dark, seen through windows)
    b.box((W - 0.3, body_half * 2 - 0.3, wall_top - floor - 0.25),
          loc=(0, 0, floor + (wall_top - floor) / 2 - 0.03),
          mat='interior', bevel=0.02)
    # roof
    b.arc_roof(body_half * 2, W - 0.1, 0.28, wall_top + 0.01, mat=paint,
               segs=10)
    # AC pods + vents
    for yy in (-3.8, 3.8):
        b.box((1.5, 2.3, 0.34), loc=(0, yy, wall_top + 0.14), mat='dark_steel',
              bevel=0.09)
    for yy in (-1.0, 1.0):
        b.cyl(0.2, 0.14, loc=(0, yy, wall_top + 0.06 + 0.07), mat='dark_steel',
              seg=14, bevel=0.02)

    # windows + frames per side
    n_win = 9
    for sx in (-1, 1):
        fx = sx * (W / 2 + 0.015)
        for i in range(n_win):
            y = -6.8 + 1.7 * i
            if abs(y - sx * 7.4) < 0.9:
                continue   # leave door space
            _window(b, (fx, y, 3.05), (1.35, 0.06, 0.78), 'x',
                    'glass', trim, opts.broken_windows, rng, opts)
        # vestibule doors
        for dy in (-1, 1):
            y = dy * 7.55
            b.box((0.08, 1.1, 2.3), loc=(fx, y, floor + 1.1), mat=trim,
                  bevel=0.02)
            b.box((0.09, 0.7, 0.6), loc=(sx * (W / 2 + 0.03), y, 3.35),
                  mat='glass', bevel=0.01)
            b.cyl(0.02, 0.1, loc=(sx * (W / 2 + 0.08), y - 0.4, floor + 1.1),
                  euler=euler(0, math.pi / 2, 0), mat='steel', seg=8)
            C.add_steps(b, (sx * (W / 2 + 0.1), y, 1.05), n=2, width=0.55,
                        drop=0.28, run=0.24, direction=dy)

    # end walls + diaphragms + end windows
    for sy in (-1, 1):
        ey = sy * (body_half - 0.04)
        b.box((W - 0.1, 0.08, wall_top - floor),
              loc=(0, ey, floor + (wall_top - floor) / 2), mat=paint,
              bevel=0.03)
        _window(b, (0, ey + sy * 0.03, 3.1), (1.7, 0.06, 0.7), 'y',
                'glass', trim, opts.broken_windows, rng, opts)
        # diaphragm (accordion tunnel)
        b.box((2.7, 0.3, 2.55), loc=(0, sy * (body_half + 0.13),
                                     floor + 1.28), mat='rubber', bevel=0.06)
        for k in range(3):
            b.box((2.76, 0.05, 2.6),
                  loc=(0, sy * (body_half + 0.05 + k * 0.1),
                       floor + 1.28), mat='rubber', bevel=0.02)

    # end handbrake + platform
    b.box((0.9, 0.4, 0.06), loc=(0.85, -half + 0.1, floor + 0.05),
          mat='dark_steel', bevel=0.015)
    C.add_brake_wheel(b, (0.85, -half + 0.18, floor + 0.5))

    # underbody equipment
    b.box((1.7, 3.2, 0.6), loc=(0, 3.0, 0.92), mat='dark_steel', bevel=0.06)
    for sx in (-1, 1):
        b.cyl(0.3, 2.4, loc=(sx * 0.6, -2.6, 0.88),
              euler=euler(math.pi / 2, 0, 0), mat='dark_steel', seg=14,
              bevel=0.04)
    b.box((1.1, 1.7, 0.55), loc=(0, -5.2, 0.95), mat='dark_steel', bevel=0.05)
    b.box((0.9, 1.3, 0.5), loc=(0.4, 0.4, 0.97), mat='dark_steel', bevel=0.05)

    _corners(b, half, W, floor)
    C.add_coupler(b, +1, half)
    C.add_coupler(b, -1, half)

    root = new_empty("car_root", (0, 0, 0))
    obj = b.to_object("body")
    obj.parent = root
    height = wall_top + 0.28 + 0.34
    meta = _common_meta("passenger", 0, half, W, height, opts)
    objects = [obj]
    objects += _add_bogies(root, 2.6, (half - 2.15, -(half - 2.15)))
    meta["paint"] = paint
    return {"root": root, "objects": objects, "meta": meta,
            "half": half, "width": W, "height": height}


# =============================================================== caboose ===
def _build_caboose(rng, opts) -> dict:
    half = 6.0
    body_half = 5.0
    W = 3.0
    floor = 1.27
    wall_top = 3.62
    paint = _paint(rng, opts, prefer=['oxide_red', 'boxcar_brown', 'maroon',
                                     'safety_orange', 'olive'])
    b = Builder()

    _underframe(b, half, W, floor, sill_h=0.30)
    # body
    b.box((W - 0.06, body_half * 2, wall_top - floor),
          loc=(0, 0, floor + (wall_top - floor) / 2), mat=paint, bevel=0.04)
    b.box((W - 0.4, body_half * 2 - 0.4, wall_top - floor - 0.3),
          loc=(0, 0, floor + (wall_top - floor) / 2 - 0.05), mat='interior',
          bevel=0.02)
    b.arc_roof(body_half * 2, W - 0.14, 0.18, wall_top + 0.01, mat=paint,
               segs=10)

    # cupola
    cup0, cup1 = -0.9, 1.7
    b.box((2.2, cup1 - cup0, 0.75), loc=(0, (cup0 + cup1) / 2, wall_top + 0.18
                                         + 0.375), mat=paint, bevel=0.05)
    cup_top = wall_top + 0.18 + 0.75
    b.arc_roof(cup1 - cup0, 2.12, 0.1, cup_top + 0.01, mat=paint, segs=8,
               yc=(cup0 + cup1) / 2)
    # cupola windows
    for sx in (-1, 1):
        _window(b, (sx * 1.11, (cup0 + cup1) / 2, wall_top + 0.6),
                (2.0, 0.06, 0.5), 'x', 'glass', paint,
                opts.broken_windows, rng, opts)
    for sy in (-1, 1):
        _window(b, (0, sy * ((cup1 - cup0) / 2 + 0.02) + (cup0 + cup1) / 2,
                    wall_top + 0.6), (1.7, 0.06, 0.5), 'y', 'glass', paint,
                opts.broken_windows, rng, opts)

    # side windows + roof stack + markers
    n_win = 3
    for sx in (-1, 1):
        fx = sx * (W / 2 - 0.02)
        for i in range(n_win):
            y = -3.3 + 3.3 * i
            _window(b, (fx, y, 3.05), (1.3, 0.06, 0.75), 'x',
                    'glass', paint, opts.broken_windows, rng, opts)
        # side door at cupola end
        b.box((0.08, 0.95, 2.1), loc=(fx, 4.2, floor + 1.05), mat=paint,
              bevel=0.02)
        b.box((0.09, 0.6, 0.55), loc=(sx * (W / 2 + 0.01), 4.2, 3.3),
              mat='glass', bevel=0.01)
    # end doors
    for sy in (-1, 1):
        ey = sy * (body_half + 0.01)
        b.box((0.95, 0.08, 2.0), loc=(0, ey, floor + 1.0), mat=paint,
              bevel=0.02)
        b.box((0.6, 0.09, 0.55), loc=(0, sy * (body_half + 0.02), 3.15),
              mat='glass', bevel=0.01)
        b.cyl(0.02, 0.1, loc=(0.4, sy * (body_half + 0.07), floor + 1.0),
              euler=euler(math.pi / 2, 0, 0), mat='steel', seg=8)
    # smoke stack + marker lights
    b.cyl(0.11, 0.34, loc=(0.6, -2.5, wall_top + 0.1 + 0.17),
          mat='dark_steel', seg=12, bevel=0.02)
    b.cyl(0.13, 0.06, loc=(0.6, -2.5, wall_top + 0.1 + 0.36), mat='soot',
          seg=12)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((0.15, 0.15, 0.2), loc=(sx * 1.3, sy * 4.6, wall_top + 0.1),
                  mat='dark_steel', bevel=0.025)
            b.box((0.1, 0.06, 0.12), loc=(sx * 1.3, sy * 4.68,
                                          wall_top + 0.12), mat='lamp',
                  bevel=0.01)

    # end platforms + railings
    for sy in (-1, 1):
        b.box((2.9, 0.85, 0.07), loc=(0, sy * (body_half + 0.45), floor + 0.04),
              mat='dark_steel', bevel=0.015)
        C.add_handrail(b, [(-1.42, sy * (body_half + 0.82), floor + 1.03),
                           (1.42, sy * (body_half + 0.82), floor + 1.03)],
                       deck_z=floor + 0.04, spacing=1.2)
        for sx in (-1, 1):
            C.add_handrail(b, [(sx * 1.42, sy * (body_half + 0.05),
                                floor + 1.03),
                               (sx * 1.42, sy * (body_half + 0.82),
                                floor + 1.03)],
                           deck_z=floor + 0.04, spacing=1.0)
            # steps off the platform
            C.add_steps(b, (sx * 1.25, sy * (body_half + 0.88), floor - 0.1),
                        n=3, width=0.5, drop=0.27, run=0.24, direction=sy)

    # ladder to roof at B end
    C.add_ladder(b, (1.0, -(body_half + 0.05), floor + 0.3), wall_top - 0.05,
                 width=0.4, face='y')
    # handbrake on +Y platform
    C.add_brake_wheel(b, (0.85, body_half + 0.55, floor + 0.55))

    # underframe
    for sx in (-1, 1):
        b.cyl(0.26, 1.8, loc=(sx * 0.55, -1.5, 0.85),
              euler=euler(math.pi / 2, 0, 0), mat='dark_steel', seg=14,
              bevel=0.04)
    b.box((1.1, 1.5, 0.5), loc=(0, 2.0, 0.95), mat='dark_steel', bevel=0.05)

    _corners(b, half, W, floor)
    C.add_coupler(b, +1, half)
    C.add_coupler(b, -1, half)

    root = new_empty("car_root", (0, 0, 0))
    obj = b.to_object("body")
    obj.parent = root
    height = cup_top + 0.1
    meta = _common_meta("caboose", 0, half, W, height, opts)
    objects = [obj]
    objects += _add_bogies(root, 1.85, (half - 1.55, -(half - 1.55)))
    meta["paint"] = paint
    return {"root": root, "objects": objects, "meta": meta,
            "half": half, "width": W, "height": height}


# =================================================================== API ===
_BUILDERS = {
    "locomotive": _build_locomotive,
    "boxcar": _build_boxcar,
    "tankcar": _build_tankcar,
    "flatcar": _build_flatcar,
    "hopper": _build_hopper,
    "passenger": _build_passenger,
    "caboose": _build_caboose,
}


def build_car(car_type: str, seed: int = 0, opts: CarOpts | None = None) -> dict:
    """Build one car; returns root/objects/meta/dims.  Seeded & procedural."""
    if car_type not in _BUILDERS:
        raise ValueError(f"unknown car type {car_type!r} "
                         f"(choose from {CAR_TYPES})")
    rng = random.Random(seed)
    opts = opts or CarOpts()
    out = _BUILDERS[car_type](rng, opts)
    out["meta"]["seed"] = seed
    # root metadata (exported as glTF extras)
    for k, v in out["meta"].items():
        try:
            out["root"][k] = v
        except Exception:
            out["root"][k] = str(v)
    return out
