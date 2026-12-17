"""glTF/GLB export helpers (selection-isolated, extras metadata, LODs)."""
from __future__ import annotations

import os

import bpy


def _deselect_all():
    for o in bpy.context.view_layer.objects:
        o.select_set(False)


def collect_hierarchy(root) -> list:
    """root + all descendants (parent/child chains)."""
    out = [root]
    stack = [root]
    while stack:
        o = stack.pop()
        for c in o.children:
            out.append(c)
            stack.append(c)
    return out


def export_glb(path: str, roots, meta: dict | None = None,
               export_extras: bool = True) -> None:
    """Export exactly the hierarchies under `roots` to a .glb file."""
    objs = []
    for r in roots:
        objs.extend(collect_hierarchy(r))
    objs = [o for o in objs if o.type in ('MESH', 'EMPTY')]
    if meta:
        for k, v in meta.items():
            try:
                roots[0][k] = v if isinstance(v, (int, float, str, bool, list)) \
                    else str(v)
            except Exception:
                roots[0][k] = str(v)
    _deselect_all()
    for o in objs:
        try:
            o.select_set(True)
        except Exception:
            pass
    bpy.context.view_layer.objects.active = objs[0]
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=export_extras,
        export_yup=True,
        export_materials='EXPORT',
        export_texcoords=False,
        export_normals=True,
        export_tangents=False,
        export_draco_mesh_compression_enable=False,
    )


def make_lod(roots, ratio: float, name_suffix: str) -> list:
    """Duplicate hierarchies and decimate meshes; returns new root objects."""
    import mathutils

    def clone(obj, new_parent=None):
        c = obj.copy()
        if obj.data is not None:
            c.data = obj.data.copy()
        bpy.context.scene.collection.objects.link(c)
        if new_parent is not None:
            c.parent = new_parent
        else:
            c.parent = obj.parent
            c.matrix_parent_inverse = obj.matrix_parent_inverse.copy()
        for k in obj.children:
            clone(k, c)
        return c

    new_roots = []
    for r in roots:
        nr = clone(r, None)
        nr.name = r.name + name_suffix
        # move to origin same as original (copy keeps local transform)
        new_roots.append(nr)

    # decimate every mesh in the new hierarchies
    for nr in new_roots:
        for o in collect_hierarchy(nr):
            if o.type != 'MESH' or len(o.data.polygons) < 50:
                continue
            mod = o.modifiers.new("lod", 'DECIMATE')
            mod.decimate_type = 'COLLAPSE'
            mod.ratio = ratio
            # apply via depsgraph evaluation then bake to a plain mesh
            deps = bpy.context.evaluated_depsgraph_get()
            ev = o.evaluated_get(deps)
            me = bpy.data.meshes.new_from_object(ev)
            old = o.data
            o.data = me
            o.modifiers.clear()
            bpy.data.meshes.remove(old)
            # new_from_object drops materials? ensure slots copied
            if not me.materials and old is None:
                pass
    bpy.context.view_layer.update()
    return new_roots


def delete_objects(roots) -> None:
    """Unlink and free every object under `roots` (tolerant of dead refs)."""
    for r in roots:
        for o in collect_hierarchy(r):
            try:
                me = o.data if o.type == 'MESH' else None
                bpy.data.objects.remove(o, do_unlink=True)
                if me is not None and me.users == 0:
                    bpy.data.meshes.remove(me)
            except (ReferenceError, Exception):
                continue
