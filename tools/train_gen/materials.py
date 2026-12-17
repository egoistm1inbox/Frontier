"""Flat-color material library + weathering node setup.

Everything is texture-less: solid base colors in the PBR baseColor, plus a
per-vertex color attribute ("Col") that carries baked AO / grime / dust.  The
attribute is multiplied into the base colour inside the node tree so the glTF
exporter emits COLOR_0 (it only exports vertex colours that the material uses).
"""
from __future__ import annotations

import bpy

# ---------------------------------------------------------------- palettes --
# All colours are linear-ish sRGB values chosen for a faded, post-apocalyptic
# industrial look.  Keep them flat and desaturated; weathering does the rest.
PAINT = {
    "oxide_red":   (0.420, 0.115, 0.075),
    "mustard":     (0.560, 0.395, 0.095),
    "cargo_blue":  (0.130, 0.235, 0.330),
    "olive":       (0.225, 0.255, 0.135),
    "bone":        (0.660, 0.640, 0.560),
    "safety_orange": (0.660, 0.270, 0.060),
    "faded_teal":  (0.115, 0.310, 0.290),
    "maroon":      (0.320, 0.090, 0.105),
    "grey_green":  (0.320, 0.345, 0.300),
    "cream":       (0.740, 0.680, 0.520),
    "railway_blue": (0.105, 0.175, 0.300),
    "boxcar_brown": (0.360, 0.170, 0.095),
}

# fixed structural colours
STRUCT = (0.105, 0.108, 0.115)      # underframe / dark steel
TRUCK = (0.135, 0.138, 0.145)       # bogie frames
STEEL = (0.430, 0.455, 0.485)       # bare metal
DARK_STEEL = (0.255, 0.260, 0.270)
RUST = (0.340, 0.150, 0.070)
WOOD = (0.300, 0.225, 0.145)
WOOD_DARK = (0.190, 0.140, 0.095)
GLASS = (0.035, 0.055, 0.065)       # dirty dark glass, opaque for perf
GLASS_BROKEN = (0.020, 0.022, 0.024)
RUBBER = (0.045, 0.045, 0.048)
SOOT = (0.030, 0.030, 0.030)
LAMP = (0.900, 0.860, 0.720)
BRASS = (0.480, 0.360, 0.170)
INTERIOR = (0.024, 0.024, 0.026)
BALLAST = (0.290, 0.275, 0.250)
RAIL_STEEL = (0.330, 0.335, 0.345)
TIE_WOOD = (0.155, 0.120, 0.085)

# weathering tints (vertex-colour multiply targets)
TINT_DUST = (0.760, 0.650, 0.470)    # desert sand dust
TINT_GRIME = (0.240, 0.230, 0.215)   # city soot
TINT_MOSS = (0.300, 0.390, 0.200)    # forest overgrowth
TINT_RUST = (0.430, 0.220, 0.110)

MATERIALS: dict[str, tuple] = {}
for _n, _c in PAINT.items():
    MATERIALS[f"paint_{_n}"] = _c
MATERIALS.update({
    "struct": STRUCT,
    "truck": TRUCK,
    "steel": STEEL,
    "dark_steel": DARK_STEEL,
    "rust": RUST,
    "wood": WOOD,
    "wood_dark": WOOD_DARK,
    "glass": GLASS,
    "glass_broken": GLASS_BROKEN,
    "rubber": RUBBER,
    "soot": SOOT,
    "lamp": LAMP,
    "brass": BRASS,
    "interior": INTERIOR,
    "ballast": BALLAST,
    "ground_asphalt": (0.135, 0.135, 0.140),
    "ground_sand": (0.610, 0.505, 0.330),
    "ground_forest": (0.165, 0.160, 0.095),
    "concrete": (0.430, 0.425, 0.410),
    "rock": (0.330, 0.305, 0.265),
    "foliage": (0.095, 0.165, 0.062),
    "foliage_dark": (0.058, 0.115, 0.045),
    "foliage_dry": (0.360, 0.310, 0.150),
    "trunk": (0.205, 0.155, 0.105),
    "rail": RAIL_STEEL,
    "tie": TIE_WOOD,
})

_cache: dict[str, bpy.types.Material] = {}
ATTR_NAME = "Col"


def _wire_vertex_color(mat: bpy.types.Material) -> None:
    """baseColor * COLOR_0 -> Principled base color (required for glTF export)."""
    nt = mat.node_tree
    nodes, links = nt.nodes, nt.links
    bsdf = nodes.get("Principled BSDF")
    if bsdf is None:
        return
    base = bsdf.inputs["Base Color"]
    if any(l.to_socket == base for l in links):
        return  # already wired
    saved_color = tuple(base.default_value)   # move current flat color into A
    attr = nodes.new("ShaderNodeAttribute")
    attr.attribute_type = 'GEOMETRY'
    attr.attribute_name = ATTR_NAME
    attr.location = (-420, 200)
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs[0].default_value = 1.0          # factor
    mix.location = (-200, 120)
    # RGBA sockets on ShaderNodeMix: 6 = A, 7 = B, output 2 = Result
    mix.inputs[6].default_value = saved_color
    links.new(attr.outputs["Color"], mix.inputs[7])
    links.new(mix.outputs[2], base)


def get_material(name: str) -> bpy.types.Material:
    """Return (and create-on-demand) a flat-color material by name."""
    cached = _cache.get(name)
    if cached is not None:
        try:
            _ = cached.name          # raises ReferenceError if purged
            return cached
        except ReferenceError:
            _cache.pop(name, None)
    color = MATERIALS.get(name)
    if color is None:
        raise KeyError(f"unknown material {name!r}; known: {sorted(MATERIALS)}")
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    metallic = 1.0 if name in ("steel", "dark_steel", "brass") else 0.0
    if name == "rail":
        metallic = 0.85
    roughness = {
        "glass": 0.15, "glass_broken": 0.6, "lamp": 0.25, "brass": 0.35,
        "steel": 0.38, "dark_steel": 0.5, "rail": 0.35, "soot": 0.95,
        "rust": 0.95, "rubber": 0.85, "interior": 0.9,
    }.get(name, 0.72 if metallic else 0.62)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    _wire_vertex_color(mat)
    _cache[name] = mat
    return mat


def palette_pick(rng, names=None) -> str:
    """Pick a random paint_* material name from the palette."""
    keys = sorted(PAINT) if names is None else list(names)
    return "paint_" + rng.choice(keys)
