"""Bake AO + weathering into the per-vertex "Col" attribute.

No textures anywhere: hemisphere raycasts (BVH) give ambient occlusion, then
grime/dust/moss masks driven by height + value-noise tint it toward a biome
palette.  The attribute is multiplied into every flat material (see
materials.py) and exported as glTF COLOR_0.
"""
from __future__ import annotations

import math

import bpy
from mathutils import Vector, noise

from .materials import ATTR_NAME

# ------------------------------------------------------------------ BVH ----
def build_world_bvh(objects) -> "BVHTree":
    from mathutils.bvhtree import BVHTree
    verts: list[Vector] = []
    polys: list[tuple] = []
    for obj in objects:
        if obj.type != 'MESH':
            continue
        me = obj.data
        mw = obj.matrix_world
        base = len(verts)
        verts.extend(mw @ v.co for v in me.vertices)
        for p in me.polygons:
            polys.append(tuple(base + i for i in p.vertices))
    return BVHTree.FromPolygons(verts, polys, all_triangles=False)


def _hemisphere_dir(n: Vector, rng) -> Vector:
    """Cosine-weighted random direction in the hemisphere around n."""
    # tangent basis
    t = Vector((0, 0, 1)) if abs(n.z) < 0.99 else Vector((1, 0, 0))
    u = n.cross(t).normalized()
    v = n.cross(u)
    r = math.sqrt(rng.random())
    phi = math.tau * rng.random()
    return (n * math.sqrt(max(0.0, 1.0 - r * r))
            + u * (r * math.cos(phi)) + v * (r * math.sin(phi))).normalized()


def bake_weather(
    objects,
    *,
    tint=(1.0, 1.0, 1.0),
    grime=0.55,           # strength of height/noise grime toward tint
    ao_strength=0.8,
    ray_dist=0.6,
    samples=7,
    dust=0.0,             # upward-facing dust settle (desert)
    moss=0.0,             # patchy green overgrowth (forest)
    soot=0.0,             # extra dark patches (burnt)
    grime_height=1.1,     # metres: grime strongest below this
    freq=1.7,
    seed=0,
) -> None:
    """Write a weathered vertex-colour attribute into every mesh object."""
    import random

    bvh = build_world_bvh(objects)
    tint = Vector(tint)
    moss_tint = Vector((0.30, 0.42, 0.19))
    dust_tint = Vector((0.78, 0.67, 0.48))
    soot_tint = Vector((0.05, 0.05, 0.05))
    off = Vector((seed * 13.7, seed * 7.3, seed * 3.1))

    for obj in objects:
        if obj.type != 'MESH':
            continue
        me = obj.data
        mw = obj.matrix_world
        nmat = mw.to_3x3()
        nverts = len(me.vertices)
        if nverts == 0:
            continue
        if ATTR_NAME not in me.color_attributes:
            me.color_attributes.new(ATTR_NAME, 'FLOAT_COLOR', 'POINT')
        col = me.color_attributes[ATTR_NAME]
        rng = random.Random(seed * 100003 + nverts)
        pos_cache = [mw @ v.co for v in me.vertices]
        nrm_cache = [(nmat @ v.normal).normalized() for v in me.vertices]

        for i in range(nverts):
            p = pos_cache[i]
            n = nrm_cache[i]

            # --- ambient occlusion (hemisphere raycast)
            occ = 0.0
            for _ in range(samples):
                d = _hemisphere_dir(n, rng)
                hit, loc, _n, _idx = bvh.ray_cast(p + n * 0.012, d, ray_dist)
                if hit:
                    occ += max(0.0, 1.0 - (loc - p).length / ray_dist)
            ao = 1.0 - ao_strength * (occ / samples)

            # --- masks
            v = (p + off) * freq
            nz = (noise.noise(v) + 1.0) * 0.5            # 0..1
            nz2 = (noise.noise(v * 3.1 + Vector((5.2, 1.3, 9.7))) + 1.0) * 0.5
            height01 = max(0.0, 1.0 - p.z / grime_height)
            gmask = min(1.0, (0.35 + 0.65 * nz) * (0.35 + 0.9 * height01)
                        * (0.55 + 0.65 * nz2)) * grime
            dmask = dust * max(0.0, n.z) * (0.45 + 0.55 * nz2)
            upface = max(0.0, n.z)
            mmask = moss * min(1.0, nz * nz2 * 2.2) * (0.3 + 0.7 * upface) \
                * (0.4 + 0.6 * max(0.0, 1.0 - p.z / 3.0))
            smask = soot * min(1.0, max(0.0, nz * 1.6 - 0.45))

            # --- combine: tint blends, then AO multiplies
            c = Vector((1.0, 1.0, 1.0))
            if gmask > 0:
                c = c.lerp(tint, min(1.0, gmask))
            if dmask > 0:
                c = c.lerp(dust_tint, min(1.0, dmask))
            if mmask > 0:
                c = c.lerp(moss_tint, min(1.0, mmask))
            if smask > 0:
                c = c.lerp(soot_tint, min(1.0, smask))
            c *= ao
            c.x = min(max(c.x, 0.0), 1.0)
            c.y = min(max(c.y, 0.0), 1.0)
            c.z = min(max(c.z, 0.0), 1.0)
            col.data[i].color = (c.x, c.y, c.z, 1.0)
        me.update()
