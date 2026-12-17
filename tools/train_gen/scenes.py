"""Apocalypse biome scenes: city blockade, desert wreck, forest reclamation.

Each scene = ground + procedural track + a train consist (with optional
derailed cars) + biome scatter props, weathered with a biome-specific bake.
"""
from __future__ import annotations

import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

from . import track as T
from .cars import CarOpts, build_car
from .ao import bake_weather
from .mesh_utils import Builder, euler, new_empty

# --------------------------------------------------------------- placement --
def place_car(result, path_points, cum, s, roll=0.0, yaw_off=0.0,
              x_off=0.0, sink=0.0) -> None:
    """Lay a built car on the path at arc-length `s` (root at rail level)."""
    p, yaw = T.point_at(path_points, cum, s)
    # lateral offset (perpendicular to path)
    lat = Vector((-math.sin(yaw), math.cos(yaw)))
    root = result["root"]
    root.location = (p.x + lat.x * x_off, p.y + lat.y * x_off, -sink)
    root.rotation_euler = (0.0, math.radians(roll), yaw + math.radians(yaw_off))


def make_consist(car_specs, path_points, s0, gap=0.0) -> list:
    """car_specs: list of dicts {type, seed, opts, ...derail kwargs}.

    Cars are spaced so their coupler snap points coincide (gap adds slack).
    Returns built results (already placed).
    """
    cum = T.path_lengths(path_points)
    results = []
    s = s0
    prev_snap = None
    for i, spec in enumerate(car_specs):
        opts = spec.get("opts") or CarOpts(
            broken_windows=spec.get("broken_windows", 0.0),
            charred=spec.get("charred", False),
            cargo=spec.get("cargo"))
        r = build_car(spec["type"], seed=spec.get("seed", 100 + i),
                      opts=opts)
        my_snap = r["meta"]["coupler_snap_m"]
        if prev_snap is not None:
            # centre distance so coupler snap empties coincide
            s += prev_snap + my_snap + gap
        place_car(r, path_points, cum, s,
                  roll=spec.get("roll", 0),
                  yaw_off=spec.get("yaw_off", 0),
                  x_off=spec.get("x_off", 0),
                  sink=spec.get("sink", 0))
        results.append(r)
        prev_snap = my_snap
    return results


# ----------------------------------------------------------------- ground --
def build_ground(name, size, material, displace=0.0, path_points=None,
                 flat_radius=6.0, seed=0, segments=48,
                 center=(0.0, 0.0)) -> bpy.types.Object:
    """Big grid ground centred on `center`; optional noise dunes that fade
    out near the track."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=segments, y_segments=segments,
                          size=size / 2)
    if center != (0.0, 0.0):
        bmesh.ops.translate(bm, verts=list(bm.verts),
                            vec=(center[0], center[1], 0.0))
    if displace > 0:
        off = Vector((seed * 7.7, seed * 3.3, 0))
        # precompute coarse distance-to-path samples
        samples = []
        if path_points:
            st = T.resample_path(path_points, step=4.0)
            samples = [Vector(p) for p in st]
        for v in bm.verts:
            d = 1.0
            if samples:
                dmin = min((Vector((v.co.x, v.co.y)) - sp).length
                           for sp in samples)
                d = max(0.0, min(1.0, (dmin - flat_radius) / 12.0))
            n = noise.noise(Vector((v.co.x * 0.045, v.co.y * 0.045, 0)) + off)
            n2 = noise.noise(Vector((v.co.x * 0.13, v.co.y * 0.13, 5.0)) + off)
            v.co.z = displace * d * (n * 0.8 + n2 * 0.35)
    bm.to_mesh(me)
    bm.free()
    from .materials import get_material
    me.materials.append(get_material(material))
    if "Col" not in me.color_attributes:
        ca = me.color_attributes.new("Col", 'FLOAT_COLOR', 'POINT')
        ca.data.foreach_set("color", [1.0, 1.0, 1.0, 1.0] * len(me.vertices))
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


# ----------------------------------------------------------------- props --
def _blob(b: Builder, loc, scale, mat, subdiv=1, jitter=0.25, rng=None):
    """Irregular rock/foliage blob (icosphere with per-vertex noise)."""
    res = bmesh.ops.create_icosphere(b.bm, subdivisions=subdiv, radius=1.0)
    verts = res["verts"]
    if rng:
        for v in verts:
            f = 1.0 + rng.uniform(-jitter, jitter)
            v.co *= f
    M = Matrix.Translation(Vector(loc)) @ Matrix.Diagonal(
        (scale[0], scale[1], scale[2], 1.0))
    bmesh.ops.transform(b.bm, matrix=M, verts=verts)
    b._stamp({f for v in verts for f in v.link_faces}, mat)


def add_rubble(b: Builder, center, count, radius, rng, mat='concrete'):
    for _ in range(count):
        a = rng.uniform(0, math.tau)
        r = radius * math.sqrt(rng.random())
        x, y = center[0] + r * math.cos(a), center[1] + r * math.sin(a)
        s = rng.uniform(0.25, 1.1)
        b.box_rot((s, s * rng.uniform(0.5, 1.6), s * rng.uniform(0.3, 0.9)),
                  loc=(x, y, s * 0.25),
                  euler=euler(rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5),
                              rng.uniform(0, math.tau)),
                  mat=mat, bevel=0.03)


def add_rock(b: Builder, x, y, s, rng):
    _blob(b, (x, y, s * 0.35), (s, s * rng.uniform(0.7, 1.3),
                                s * rng.uniform(0.5, 0.9)), 'rock',
          subdiv=1, jitter=0.35, rng=rng)


def add_bush(b: Builder, x, y, s, rng, mat='foliage_dry'):
    _blob(b, (x, y, s * 0.5), (s, s * 0.9, s * 0.6), mat, subdiv=1,
          jitter=0.3, rng=rng)


def add_tree(b: Builder, x, y, scale, rng, dead=False, lean=0.0,
             mat='trunk', canopy='foliage_dark'):
    h = 3.2 * scale * rng.uniform(0.8, 1.3)
    r = 0.14 * scale * rng.uniform(0.8, 1.4)
    lx = math.radians(lean) * rng.uniform(0.5, 1.0)
    ly = rng.uniform(-4, 4)
    b.cyl(r, h, loc=(x, y, h / 2), euler=euler(lx, math.radians(ly), 0),
          mat=mat, seg=8, r2=r * 0.7)
    if dead:
        for k in range(rng.randint(2, 4)):
            a = rng.uniform(0, math.tau)
            z = h * rng.uniform(0.5, 0.95)
            tip = (x + math.cos(a) * scale * 1.2, y + math.sin(a) * scale * 1.2,
                   z + scale * 0.8)
            b.tube([(x, y, z), tip], r=r * 0.35, mat=mat, seg=6,
                   joints=False)
    else:
        n = rng.randint(2, 4)
        for k in range(n):
            a = rng.uniform(0, math.tau)
            rr = rng.uniform(0, 0.7) * scale
            cz = h + rng.uniform(-0.4, 0.7) * scale
            cr = rng.uniform(1.1, 1.9) * scale
            _blob(b, (x + math.cos(a) * rr, y + math.sin(a) * rr, cz),
                  (cr, cr * rng.uniform(0.8, 1.2), cr * 0.75), canopy,
                  subdiv=1, jitter=0.28, rng=rng)


def add_weeds(b: Builder, path_points, count, rng, spread=3.2,
              mat='foliage_dry'):
    cum = T.path_lengths(path_points)
    total = cum[-1]
    for _ in range(count):
        s = rng.uniform(0.5, total - 0.5)
        p, yaw = T.point_at(path_points, cum, s)
        side = rng.choice((-1, 1))
        off = rng.uniform(1.9, spread) * side
        x = p.x - math.sin(yaw) * off
        y = p.y + math.cos(yaw) * off
        sc = rng.uniform(0.10, 0.3)
        _blob(b, (x, y, sc * 0.7), (sc, sc, sc * 1.8), mat, subdiv=1,
              jitter=0.4, rng=rng)


def add_cactus(b: Builder, x, y, scale, rng):
    h = 2.2 * scale
    b.cyl(0.17 * scale, h, loc=(x, y, h / 2), mat='foliage', seg=10,
          r2=0.13 * scale)
    for side in (-1, 1):
        if rng.random() < 0.75:
            z = h * rng.uniform(0.4, 0.6)
            b.cyl(0.1 * scale, 0.7 * scale,
                  loc=(x + side * 0.32 * scale, y, z),
                  euler=euler(0, math.radians(90), 0), mat='foliage', seg=8)
            b.cyl(0.1 * scale, 0.8 * scale,
                  loc=(x + side * 0.62 * scale, y, z + 0.4 * scale),
                  mat='foliage', seg=8, r2=0.08 * scale)


# ================================================================ scenes ===
def build_city_blockade(seed=0) -> dict:
    rng = random.Random(seed * 31 + 5)
    path = T.straight_path(150, angle_deg=90, origin=(0, -75))
    cum = T.path_lengths(path)

    roots, bake_objs = [], []
    ground = build_ground("ground_city", 260, "ground_asphalt",
                          displace=0.0, path_points=path, seed=seed)
    roots.append(ground)
    trk = T.build_track(path, "track")
    roots.append(trk)

    specs = [
        {"type": "locomotive", "seed": 101, "broken_windows": 0.3,
         "charred": rng.random() < 0.5},
        {"type": "boxcar", "seed": 202},
        {"type": "tankcar", "seed": 303},
        # derailed hopper shoved off the rails
        {"type": "hopper", "seed": 404, "roll": -11, "yaw_off": 9,
         "x_off": 1.7, "sink": 0.12},
        {"type": "boxcar", "seed": 505, "charred": True,
         "broken_windows": 0.0},
    ]
    results = make_consist(specs, path, s0=40.0, gap=0.15)
    for r in results:
        roots.append(r["root"])
        bake_objs.extend(r["objects"])

    # rubble around the derail + scattered debris
    b = Builder()
    derailed_pos = results[3]["root"].location
    add_rubble(b, (derailed_pos.x, derailed_pos.y), 26, 9.0, rng)
    for _ in range(22):
        p, _yaw = T.point_at(path, cum, rng.uniform(5, 145))
        off = rng.choice((-1, 1)) * rng.uniform(5, 26)
        add_rubble(b, (p.x - math.sin(math.pi / 2) * off * -1,
                       p.y + math.cos(math.pi / 2) * off), 3, 2.5, rng)
    # broken concrete slabs + a leaning wall piece
    for _ in range(10):
        p, _yaw = T.point_at(path, cum, rng.uniform(8, 142))
        off = rng.choice((-1, 1)) * rng.uniform(6, 20)
        b.box_rot((rng.uniform(1.2, 3.2), rng.uniform(0.8, 2.0),
                   rng.uniform(0.15, 0.4)),
                  loc=(p.x + off, p.y, 0.15),
                  euler=euler(rng.uniform(-0.2, 0.2), rng.uniform(-0.25, 0.25),
                              rng.uniform(0, math.tau)),
                  mat='concrete', bevel=0.04)
    # sparse dead weeds through the asphalt
    add_weeds(b, path, 46, rng, spread=6.0, mat='foliage_dry')
    props = b.to_object("props_city")
    roots.append(props)

    bake_weather(bake_objs, tint=(0.34, 0.33, 0.31), grime=0.72, soot=0.18,
                 samples=6, seed=seed, grime_height=1.4)
    return {"roots": roots, "cars": results, "path": path,
            "meta": {"scene": "city_blockade", "biome": "city", "seed": seed,
                     "cars": [r["meta"]["car_type"] for r in results]}}


def build_desert_run(seed=0) -> dict:
    rng = random.Random(seed * 47 + 11)
    path = T.s_curve_path(170, 16, origin=(-10, -85), angle_deg=90,
                          segments=48)
    cum = T.path_lengths(path)

    roots, bake_objs = [], []
    ground = build_ground("ground_desert", 340, "ground_sand",
                          displace=1.1, path_points=path, flat_radius=7.0,
                          seed=seed, segments=56, center=(-10, 0))
    roots.append(ground)
    trk = T.build_track(path, "track")
    roots.append(trk)

    specs = [
        {"type": "locomotive", "seed": 111, "broken_windows": 0.45},
        {"type": "flatcar", "seed": 222, "cargo": "pipes"},
        {"type": "boxcar", "seed": 333},
        {"type": "tankcar", "seed": 444},
        {"type": "boxcar", "seed": 555},
        {"type": "caboose", "seed": 666},
    ]
    results = make_consist(specs, path, s0=46.0, gap=0.1)
    for r in results:
        roots.append(r["root"])
        bake_objs.extend(r["objects"])

    # a rolled-off tankcar + a popped boxcar beside the curve
    tank = build_car("tankcar", seed=777, opts=CarOpts())
    cum2 = T.path_lengths(path)
    place_car(tank, path, cum2, 118.0, roll=68, yaw_off=-16, x_off=-5.2,
              sink=0.75)
    roots.append(tank["root"])
    bake_objs.extend(tank["objects"])
    box = build_car("boxcar", seed=888, opts=CarOpts(charred=True))
    place_car(box, path, cum2, 95.0, roll=14, yaw_off=22, x_off=4.6,
              sink=0.35)
    roots.append(box["root"])
    bake_objs.extend(box["objects"])

    b = Builder()
    # rocks + dry bushes + cacti along the right-of-way
    for _ in range(38):
        p, _yaw = T.point_at(path, cum, rng.uniform(2, 168))
        off = rng.choice((-1, 1)) * rng.uniform(5, 45)
        yaw = math.pi / 2
        x = p.x - math.sin(yaw) * off + rng.uniform(-6, 6)
        y = p.y + math.cos(yaw) * off + rng.uniform(-6, 6)
        add_rock(b, x, y, rng.uniform(0.3, 1.6), rng)
    for _ in range(24):
        p, _yaw = T.point_at(path, cum, rng.uniform(2, 168))
        off = rng.choice((-1, 1)) * rng.uniform(4.5, 30)
        x = p.x - off
        y = p.y + rng.uniform(-4, 4)
        add_bush(b, x, y, rng.uniform(0.4, 1.1), rng, mat='foliage_dry')
    for _ in range(5):
        p, _yaw = T.point_at(path, cum, rng.uniform(10, 160))
        off = rng.choice((-1, 1)) * rng.uniform(8, 26)
        add_cactus(b, p.x - off, p.y, rng.uniform(0.8, 1.5), rng)
    # sand drifts hugging the rolled tankcar
    tx, ty = tank["root"].location.x, tank["root"].location.y
    for k in range(4):
        a = rng.uniform(0, math.tau)
        _blob(b, (tx + math.cos(a) * 3.2, ty + math.sin(a) * 3.2, -0.1),
              (rng.uniform(2.0, 3.6), rng.uniform(2.0, 3.6), 0.75),
              'ground_sand', subdiv=2, jitter=0.3, rng=rng)
    add_weeds(b, path, 34, rng, spread=5.5, mat='foliage_dry')
    props = b.to_object("props_desert")
    roots.append(props)

    bake_weather(bake_objs, tint=(0.78, 0.68, 0.50), grime=0.55, dust=0.75,
                 samples=6, seed=seed, grime_height=1.6)
    return {"roots": roots, "cars": results + [tank, box], "path": path,
            "meta": {"scene": "desert_run", "biome": "desert", "seed": seed,
                     "cars": [r["meta"]["car_type"] for r in results]
                             + ["tankcar_derailed", "boxcar_derailed"]}}


def build_forest_reclaim(seed=0) -> dict:
    rng = random.Random(seed * 59 + 23)
    path = T.arc_path(420, 16, origin=(420, -80), start_deg=250, step=2.5)
    # gentle arc ~117m
    cum = T.path_lengths(path)

    roots, bake_objs = [], []
    ground = build_ground("ground_forest", 340, "ground_forest",
                          displace=0.5, path_points=path, flat_radius=6.5,
                          seed=seed, segments=52, center=(333, -485))
    roots.append(ground)
    trk = T.build_track(path, "track")
    roots.append(trk)

    specs = [
        {"type": "locomotive", "seed": 121, "broken_windows": 0.55,
         "charred": True},
        {"type": "boxcar", "seed": 232},
        {"type": "flatcar", "seed": 343, "cargo": "crates"},
        {"type": "boxcar", "seed": 454},
        {"type": "caboose", "seed": 565},
    ]
    results = make_consist(specs, path, s0=30.0, gap=0.1)
    for r in results:
        roots.append(r["root"])
        bake_objs.extend(r["objects"])

    b = Builder()
    # dense trees flanking the right-of-way
    for _ in range(58):
        p, _yaw = T.point_at(path, cum, rng.uniform(0, cum[-1]))
        off = rng.choice((-1, 1)) * rng.uniform(6.5, 55)
        yaw = math.atan2(path[-1][1] - path[0][1], path[-1][0] - path[0][0])
        x = p.x - math.sin(yaw) * off + rng.uniform(-5, 5)
        y = p.y + math.cos(yaw) * off + rng.uniform(-5, 5)
        dead = rng.random() < 0.22
        add_tree(b, x, y, rng.uniform(0.7, 1.6), rng, dead=dead,
                 lean=rng.uniform(-8, 8),
                 canopy='foliage_dark' if rng.random() < 0.6 else 'foliage')
    # bushes crowding the rails + on the cars' doorstep
    for _ in range(34):
        p, _yaw = T.point_at(path, cum, rng.uniform(0, cum[-1]))
        off = rng.choice((-1, 1)) * rng.uniform(3.4, 9)
        yaw = math.pi / 2
        add_bush(b, p.x - off + rng.uniform(-2, 2),
                 p.y + rng.uniform(-2, 2), rng.uniform(0.5, 1.3), rng,
                 mat='foliage' if rng.random() < 0.6 else 'foliage_dark')
    # weeds growing between the sleepers
    add_weeds(b, path, 90, rng, spread=2.6, mat='foliage')
    # a tree leaning across the consist + a fallen trunk
    p50, _ = T.point_at(path, cum, 62.0)
    add_tree(b, p50.x + 7.5, p50.y, 1.7, rng, dead=True, lean=-24)
    p80, _ = T.point_at(path, cum, 92.0)
    b.cyl(0.3, 9.0, loc=(p80.x - 4.5, p80.y + 3.0, 1.1),
          euler=euler(math.radians(78), 0, math.radians(35)), mat='trunk',
          seg=10, r2=0.22)
    props = b.to_object("props_forest")
    roots.append(props)

    bake_weather(bake_objs, tint=(0.44, 0.47, 0.34), grime=0.68, moss=0.8,
                 samples=6, seed=seed, grime_height=1.8)
    return {"roots": roots, "cars": results, "path": path,
            "meta": {"scene": "forest_reclaim", "biome": "forest",
                     "seed": seed,
                     "cars": [r["meta"]["car_type"] for r in results]}}


SCENES = {
    "city": build_city_blockade,
    "desert": build_desert_run,
    "forest": build_forest_reclaim,
}
