"""bmesh construction helpers for the procedural train generator.

Everything is built from parametric primitives with small edge bevels (so
silhouettes catch light like real hard-surface game art) and shaded by angle.
"""
from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from .materials import get_material

SHADE_ANGLE = math.radians(40.0)


def _faces_of(res) -> set:
    faces = set()
    for v in res.get("verts", []):
        faces.update(v.link_faces)
    return faces


class Builder:
    """Accumulates bmesh geometry tagged with flat-color material names."""

    def __init__(self):
        self.bm = bmesh.new()
        self.mat_names: list[str] = []

    # ------------------------------------------------------------- internals
    def _mi(self, mat: str) -> int:
        try:
            return self.mat_names.index(mat)
        except ValueError:
            self.mat_names.append(mat)
            return len(self.mat_names) - 1

    def _stamp(self, faces, mat: str) -> None:
        idx = self._mi(mat)
        for f in faces:
            f.material_index = idx

    # ------------------------------------------------------------ primitives
    def box(self, size, loc=(0, 0, 0), mat="struct", bevel=0.014, seg=2) -> None:
        """Axis-aligned box (size = full dimensions), chamfered edges."""
        sx, sy, sz = size
        res = bmesh.ops.create_cube(self.bm, size=1.0)
        verts = res["verts"]
        M = Matrix.Translation(Vector(loc)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.transform(self.bm, matrix=M, verts=verts)
        faces = _faces_of(res)
        self._stamp(faces, mat)
        if bevel > 0:
            b = min(bevel, sx * 0.45, sy * 0.45, sz * 0.45)
            bev = bmesh.ops.bevel(self.bm, geom=list(verts), offset=b,
                                  segments=seg, profile=0.7, affect='EDGES',
                                  clamp_overlap=True)
            self._stamp(_faces_of(bev), mat)

    def box_rot(self, size, loc, euler: Euler, mat="struct", bevel=0.014,
                seg=2) -> None:
        """Box with full euler rotation about its own centre."""
        sx, sy, sz = size
        res = bmesh.ops.create_cube(self.bm, size=1.0)
        verts = res["verts"]
        M = Matrix.Translation(Vector(loc)) @ euler.to_matrix().to_4x4() \
            @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.transform(self.bm, matrix=M, verts=verts)
        faces = _faces_of(res)
        self._stamp(faces, mat)
        if bevel > 0:
            b = min(bevel, sx * 0.45, sy * 0.45, sz * 0.45)
            bev = bmesh.ops.bevel(self.bm, geom=list(verts), offset=b,
                                  segments=seg, profile=0.7, affect='EDGES',
                                  clamp_overlap=True)
            self._stamp(_faces_of(bev), mat)

    def cyl(self, r, depth, loc=(0, 0, 0), euler: Euler | None = None,
            mat="steel", seg=16, r2=None, cap=True, bevel=0.0) -> None:
        """Cylinder/cone along local Z, optionally rotated+translated."""
        res = bmesh.ops.create_cone(
            self.bm, cap_ends=cap, cap_tris=False, segments=seg,
            radius1=r, radius2=(r if r2 is None else r2), depth=depth)
        verts = res["verts"]
        M = Matrix.Translation(Vector(loc))
        if euler is not None:
            M = M @ euler.to_matrix().to_4x4()
        bmesh.ops.transform(self.bm, matrix=M, verts=verts)
        faces = _faces_of(res)
        self._stamp(faces, mat)
        if bevel > 0:
            bev = bmesh.ops.bevel(self.bm, geom=list(verts), offset=bevel,
                                  segments=1, profile=0.7, affect='EDGES',
                                  clamp_overlap=True)
            self._stamp(_faces_of(bev), mat)

    def sphere(self, r, loc=(0, 0, 0), mat="steel", u=10, v=6) -> None:
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v,
                                        radius=r)
        bmesh.ops.transform(self.bm,
                            matrix=Matrix.Translation(Vector(loc)),
                            verts=res["verts"])
        self._stamp(_faces_of(res), mat)

    def ico(self, r, loc=(0, 0, 0), mat="steel", subdiv=1, scale=None) -> None:
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=subdiv,
                                         radius=r)
        M = Matrix.Translation(Vector(loc))
        if scale is not None:
            M = M @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        bmesh.ops.transform(self.bm, matrix=M, verts=res["verts"])
        self._stamp(_faces_of(res), mat)

    def tube(self, points, r=0.02, mat="steel", seg=10, joints=True) -> None:
        """Poly-line of cylinders with sphere joints (handrails, pipes)."""
        pts = [Vector(p) for p in points]
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            d = b - a
            L = d.length
            if L < 1e-6:
                continue
            res = bmesh.ops.create_cone(
                self.bm, cap_ends=True, cap_tris=False, segments=seg,
                radius1=r, radius2=r, depth=L)
            quat = d.to_track_quat('Z', 'Y')
            M = Matrix.Translation((a + b) * 0.5) @ quat.to_matrix().to_4x4()
            bmesh.ops.transform(self.bm, matrix=M, verts=res["verts"])
            self._stamp(_faces_of(res), mat)
        if joints:
            for p in pts[1:-1]:
                self.sphere(r * 1.03, p, mat, u=8, v=5)

    def lathe(self, profile, loc=(0, 0, 0), axis='X', mat="steel",
              steps=28, pre=None) -> None:
        """Revolve a CLOSED (radius, axial) profile around an axis.

        The profile is auto-closed (first point appended) so the result is a
        watertight solid of revolution — no boundary filling needed.  Points
        near r=0 form a small bore hidden behind the axle.  `pre` is an extra
        transform applied after the axis alignment (e.g. Rotation(pi, Z) to
        flip a wheel's flange side).
        """
        prof = [(float(r), float(a)) for r, a in profile]
        if (prof[0][0], prof[0][1]) != (prof[-1][0], prof[-1][1]):
            prof.append(prof[0])

        verts_before = set(self.bm.verts)
        faces_before = set(self.bm.faces)

        loop = [self.bm.verts.new((r, 0.0, a)) for r, a in prof]
        edges = [self.bm.edges.new((loop[i], loop[i + 1]))
                 for i in range(len(loop) - 1)]
        axis_vec = {'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1)}[axis]
        bmesh.ops.spin(self.bm, geom=loop + edges, cent=(0, 0, 0),
                       axis=axis_vec, angle=math.tau, steps=steps,
                       use_merge=True)

        new_verts = set(self.bm.verts) - verts_before
        new_faces = set(self.bm.faces) - faces_before
        self._stamp(new_faces, mat)

        M = Matrix.Translation(Vector(loc))
        if axis == 'X':
            M = M @ Matrix.Rotation(math.radians(90), 4, 'Y')  # local z -> x
        elif axis == 'Y':
            M = M @ Matrix.Rotation(math.radians(-90), 4, 'X')  # local z -> y
        if pre is not None:
            M = M @ pre
        bmesh.ops.transform(self.bm, matrix=M, verts=list(new_verts))

    # --------------------------------------------------------------- helpers
    def arc_roof(self, length, width, rise, z0, mat="steel", segs=10,
                 ribs=0.0, rib_mat=None, yc=0.0, skirt=0.13) -> None:
        """Shallow parabolic roof surface spanning `width` (X) over `length`
        (Y) centred at y=yc, crown at z0+rise.  A vertical skirt drops from
        both side edges so the shell covers wall tops without z-fighting.
        ribs>0 adds proud transverse corrugations."""

        def surf_z(x):
            t = 2.0 * x / width
            return z0 + rise * (1.0 - t * t)

        nx = segs + 1
        ny = max(4, int(length / 1.2))
        grid = []
        for j in range(ny + 1):
            y = yc - length / 2 + length * j / ny
            row = [self.bm.verts.new(
                (-width / 2 + width * i / (nx - 1), y,
                 surf_z(-width / 2 + width * i / (nx - 1))))
                for i in range(nx)]
            grid.append(row)
        faces = []
        for j in range(ny):
            for i in range(nx - 1):
                faces.append(self.bm.faces.new(
                    (grid[j][i], grid[j][i + 1], grid[j + 1][i + 1],
                     grid[j + 1][i])))
        self._stamp(faces, mat)
        for f in faces:
            f.smooth = True
        # side skirts (outward-facing, drop below the shell edge)
        if skirt > 0:
            for i in (0, nx - 1):
                below = [self.bm.verts.new(
                    (grid[j][i].co.x, grid[j][i].co.y,
                     grid[j][i].co.z - skirt)) for j in range(ny + 1)]
                for j in range(ny):
                    if i == 0:   # -X side -> normal -X
                        f = self.bm.faces.new(
                            (grid[j][i], grid[j + 1][i],
                             below[j + 1], below[j]))
                    else:        # +X side -> normal +X
                        f = self.bm.faces.new(
                            (grid[j + 1][i], grid[j][i],
                             below[j], below[j + 1]))
                    f.material_index = self._mi(mat)
        if ribs > 0:
            y = -length / 2 + ribs
            while y < length / 2 - 0.1:
                pts = [(-width / 2 + width * i / (nx - 1), y,
                        surf_z(-width / 2 + width * i / (nx - 1)) + 0.016)
                       for i in range(0, nx, 2)]
                self.tube(pts, r=0.02, mat=rib_mat or mat, seg=6,
                          joints=False)
                y += ribs

    def rib_row(self, start, end, count, size, mat, bevel=0.008) -> None:
        """`count` repeated boxes between start/end (corrugation ribs etc.)."""
        a, b = Vector(start), Vector(end)
        d = b - a
        for i in range(count):
            t = (i + 0.5) / count
            self.box(size, loc=a + d * t, mat=mat, bevel=bevel)

    # ---------------------------------------------------------------- finish
    def to_object(self, name: str, collection=None) -> bpy.types.Object:
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for mn in self.mat_names:
            me.materials.append(get_material(mn))
        # every material multiplies COLOR_0; default to white so un-baked
        # meshes (track, props) render their flat colour correctly
        if "Col" not in me.color_attributes:
            ca = me.color_attributes.new("Col", 'FLOAT_COLOR', 'POINT')
            ca.data.foreach_set("color", [1.0, 1.0, 1.0, 1.0] * len(me.vertices))
        shade_by_angle(me)
        obj = bpy.data.objects.new(name, me)
        (collection or bpy.context.scene.collection).objects.link(obj)
        return obj


def shade_by_angle(mesh: bpy.types.Mesh, angle: float = SHADE_ANGLE) -> None:
    """Smooth shading with sharp edges above `angle` (replaces auto-smooth)."""
    cos_lim = math.cos(angle)
    for p in mesh.polygons:
        p.use_smooth = True
    edge_faces: dict = {}
    for p in mesh.polygons:
        for ek in p.edge_keys:
            edge_faces.setdefault(ek, []).append(p)
    key_to_edge = {e.key: e for e in mesh.edges}
    for key, polys in edge_faces.items():
        if len(polys) != 2:
            continue
        if polys[0].normal.dot(polys[1].normal) < cos_lim:
            e = key_to_edge.get(key)
            if e is not None:
                e.use_edge_sharp = True


def euler(x=0.0, y=0.0, z=0.0) -> Euler:
    return Euler((x, y, z), 'XYZ')


def new_empty(name: str, loc, parent=None) -> bpy.types.Object:
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.3
    bpy.context.scene.collection.objects.link(e)
    e.location = loc
    if parent is not None:
        e.parent = parent
    return e
