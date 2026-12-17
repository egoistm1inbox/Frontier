"""Cycles CPU studio/beauty renders for the generated trains."""
from __future__ import annotations

import math
import os

import bpy
from mathutils import Vector


def _clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        if m.users == 0:
            bpy.data.meshes.remove(m)


def _bounds(objects):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in objects:
        if o.type != 'MESH':
            continue
        for corner in o.bound_box:
            w = o.matrix_world @ Vector(corner)
            mins = Vector((min(mins[i], w[i]) for i in range(3)))
            maxs = Vector((max(maxs[i], w[i]) for i in range(3)))
    return mins, maxs


def setup_studio(ground_size=400.0, ground_color=(0.42, 0.42, 0.43),
                 world=(0.20, 0.21, 0.23), sun_energy=4.5, ground=True):
    """Neutral studio: ground plane, world light, sun key + area fill."""
    scene = bpy.context.scene
    # idempotent: drop any previous rig so repeated calls don't stack lights
    for o in list(bpy.data.objects):
        if o.name in ("key", "fill", "ground"):
            try:
                bpy.data.objects.remove(o, do_unlink=True)
            except Exception:
                pass
    # world
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (*world, 1.0)
    bg.inputs[1].default_value = 1.0
    # ground
    if ground:
        me = bpy.data.meshes.new("ground")
        import bmesh
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1,
                              size=ground_size / 2)
        bm.to_mesh(me)
        bm.free()
        mat = bpy.data.materials.get("_ground") or bpy.data.materials.new("_ground")
        if mat.node_tree is None:
            mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*ground_color, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.95
        me.materials.append(mat)
        g = bpy.data.objects.new("ground", me)
        scene.collection.objects.link(g)
    # sun
    sun_d = bpy.data.lights.new("key", 'SUN')
    sun_d.energy = sun_energy
    sun_d.angle = math.radians(4)
    sun = bpy.data.objects.new("key", sun_d)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(52), 0, math.radians(38))
    # soft fill from camera side
    fill_d = bpy.data.lights.new("fill", 'AREA')
    fill_d.energy = 900
    fill_d.size = 24
    fill = bpy.data.objects.new("fill", fill_d)
    scene.collection.objects.link(fill)
    fill.location = (30, -34, 26)
    fill.rotation_euler = (Vector((0, 0, 2)) - fill.location).to_track_quat(
        '-Z', 'Y').to_euler()
    return scene


def add_camera(target: Vector, distance: float, yaw_deg=140, pitch_deg=12,
               lens=55, offset=(0.0, 0.0, 0.0)):
    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = lens
    cam = bpy.data.objects.new("cam", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    dir_vec = Vector((
        math.cos(pitch) * math.sin(yaw),
        -math.cos(pitch) * math.cos(yaw),
        math.sin(pitch),
    ))
    cam.location = target + Vector(offset) + dir_vec * distance
    look = (target + Vector(offset)) - cam.location
    cam.rotation_euler = look.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = cam
    return cam


def render(path: str, size=(1280, 720), samples=40, engine='CYCLES',
           transparent=False, denoise=True):
    scene = bpy.context.scene
    scene.render.engine = engine
    if engine == 'CYCLES':
        scene.cycles.device = 'CPU'
        scene.cycles.samples = samples
        scene.cycles.use_denoising = denoise
        scene.cycles.max_bounces = 6
        scene.cycles.caustics_reflective = False
        scene.cycles.caustics_refractive = False
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.render.image_settings.file_format = 'PNG' 
    scene.render.filepath = path
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    return path


def beauty_shot(path, objects, size=(1280, 720), samples=40,
                yaw_deg=140, pitch_deg=12, lens=55, ground=True,
                frame_pad=1.18, **studio_kw):
    """Frame `objects` in a studio 3/4 view and render to `path`."""
    studio_kw.setdefault("ground", ground)
    setup_studio(**studio_kw)
    mins, maxs = _bounds(objects)
    center = (mins + maxs) / 2
    span = max(maxs - mins)
    # distance to fit with sensor/lens
    sensor = 36.0
    fov = 2 * math.atan(sensor / (2 * lens))
    dist = (span * frame_pad / 2) / math.tan(fov / 2)
    add_camera(center, dist, yaw_deg=yaw_deg, pitch_deg=pitch_deg, lens=lens,
               offset=(0, 0, span * 0.03))
    return render(path, size=size, samples=samples)


def top_shot(path, objects, size=(1280, 720), samples=32, ground=True,
             height=None, **studio_kw):
    studio_kw.setdefault("ground", ground)
    setup_studio(**studio_kw)
    mins, maxs = _bounds(objects)
    center = (mins + maxs) / 2
    span = max(maxs.x - mins.x, maxs.y - mins.y)
    lens = 35
    sensor = 36.0
    fov = 2 * math.atan(sensor / (2 * lens))
    dist = (span * 1.35 / 2) / math.tan(fov / 2)
    add_camera(center, dist, yaw_deg=0, pitch_deg=89, lens=lens,
               offset=(0, 0, 0))
    return render(path, size=size, samples=samples)
