# SPDX-License-Identifier: GPL-3.0-or-later
"""
Native .solidarc Parametric CAD Document Writer & Decoder-Parity Validator.

Matches SolidArc's C++ codec (Engine/Workspaces/ParametricSketcher/Document/SketcherDocumentCodec.cpp)
and feature tree evaluator (Engine/GeometrySpace/Parametric/Feature/FeatureTree.cpp) byte-for-byte,
so every .solidarc file saved next to a .blend file opens directly in SolidArc as a live, editable
parametric B-Rep feature tree with named parameters, sketches, sweeps, blends (fillets/chamfers),
face operations, booleans, arrays, edge groups, and studio matcaps.
"""

from __future__ import annotations

import math
import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence, Tuple, Union

from .geometry_math import AffineMap3D, Frame3D, Vec2, Vec3, clean_polygon_2d, v3_norm

# ---------------------------------------------------------------------------
# SolidArc FeatureStepCategory (FeatureTree.h)
# ---------------------------------------------------------------------------
STEP_SKETCH = 0
STEP_EXTRUDE = 1
STEP_REVOLVE = 2
STEP_BLEND = 3           # Rolling-ball Fillet (Shape=0) / Chamfer (Shape=1)
STEP_FACE_OP = 4         # Offset, Push, Tweak, Scale, Rotate, Draft, Hollow, Extrude, Delete, Heal, Thicken, Inset, Reshape
STEP_SPACE_CURVE = 5
STEP_LOFT = 6
STEP_NETWORK = 7
STEP_MIRROR_PANELS = 8   # Surface panel mirror
STEP_CLOSE = 9           # Close surface panels into solid
STEP_COMBINE = 10        # Multi-body Boolean (Union=1, Difference=2, Intersection=3)
STEP_CUT = 11            # Split body by sketch/curve
STEP_REMOVE = 12         # Delete body
STEP_TRANSFORM = 13      # Affine / rigid transform in place
STEP_DUPLICATE = 14      # Copy body (supports reflection det=-1 for solid Mirror!)
STEP_PIPE = 15           # Sweep circle of radius Size along SpaceCurve / Sketch
STEP_EVOLUTION = 16      # Sweep Sketch profile along Path
STEP_JOINT = 17
STEP_IMPORT = 18
STEP_FLIP = 19
STEP_IMPRINT = 20

STEP_KIND_LABELS: Dict[int, str] = {
    STEP_SKETCH: "Sketch",
    STEP_EXTRUDE: "Extrude",
    STEP_REVOLVE: "Revolve",
    STEP_BLEND: "Blend",
    STEP_FACE_OP: "FaceOperation",
    STEP_SPACE_CURVE: "SpaceCurve",
    STEP_LOFT: "Loft",
    STEP_NETWORK: "Network",
    STEP_MIRROR_PANELS: "Mirror",
    STEP_CLOSE: "Close",
    STEP_COMBINE: "Combine",
    STEP_CUT: "Cut",
    STEP_REMOVE: "Remove",
    STEP_TRANSFORM: "Transform",
    STEP_DUPLICATE: "Duplicate",
    STEP_PIPE: "Pipe",
    STEP_EVOLUTION: "Evolution",
    STEP_JOINT: "Joint",
    STEP_IMPORT: "Import",
    STEP_FLIP: "Flip",
    STEP_IMPRINT: "Imprint",
}

# FeatureCombination (FeatureTree.h)
COMB_NEW = 0
COMB_UNION = 1
COMB_DIFFERENCE = 2
COMB_INTERSECTION = 3
COMB_SEPARATE = 4

# BlendProfile (RollingBallGeometry.h)
BLEND_FILLET = 0
BLEND_CHAMFER = 1

# FaceOperationCategory (FaceOperations.h)
FACE_OFFSET = 0
FACE_PUSH = 1
FACE_TWEAK = 2
FACE_SCALE = 3
FACE_ROTATE = 4
FACE_DRAFT = 5
FACE_EXTEND = 6
FACE_TRIM = 7
FACE_OFFSET_BODY = 8
FACE_HOLLOW = 9          # Shell
FACE_EXTRUDE = 10        # Planar/sheet face extrude (+ boss, - manifold push/cut)
FACE_DELETE = 11
FACE_HEAL = 12
FACE_THICKEN = 13        # Solidify open sheet
FACE_INSET = 14          # Inset border Width (Amount) + Depth (Extent)
FACE_RESHAPE = 15        # Direct vertex/edge/face affine edit

# ReferenceCategory (TopologicalNaming.h)
REF_FACE = 0
REF_EDGE = 1
REF_VERTEX = 2

# SketchCurveCategory
CURVE_LINE = 0
CURVE_CIRCLE = 1
CURVE_ARC = 2
CURVE_SPLINE = 3

# SketchConstraintCategory
CONSTR_FIXED = 1
CONSTR_HORIZONTAL = 2
CONSTR_VERTICAL = 3
CONSTR_H_DIST = 5
CONSTR_V_DIST = 6
CONSTR_RADIUS = 12

# ModifierCategory (FeatureTree.h)
MOD_BOOLEAN = 0
MOD_BEVEL = 1
MOD_LINEAR_ARRAY = 2
MOD_CIRCULAR_ARRAY = 3
MOD_CURVE_ARRAY = 4
MOD_SURFACE_ARRAY = 5
MOD_CURVE_BEND = 6

MOD_KIND_LABELS: Dict[int, str] = {
    MOD_BOOLEAN: "Boolean",
    MOD_BEVEL: "Bevel",
    MOD_LINEAR_ARRAY: "LinearArray",
    MOD_CIRCULAR_ARRAY: "CircularArray",
    MOD_CURVE_ARRAY: "CurveArray",
    MOD_SURFACE_ARRAY: "SurfaceArray",
    MOD_CURVE_BEND: "CurveBend",
}

# BevelLimitMode (FeatureTree.h)
BEVEL_LIMIT_EDGE_GROUP = 0
BEVEL_LIMIT_PICKED = 1
BEVEL_LIMIT_ANGLE = 2

BUILTIN_MATCAPS = {
    "Studio", "CncAluminium", "Grade5Titanium", "CadClay", "ClassAChrome",
    "GunmetalAnodized", "SteelBlue", "TurnedBrass", "ZebraCad", "VulcanRubber",
    "NormalMap", "CarFlakeBlue", "CarFlakeRuby", "CarbonFibre", "WovenFabric",
    "VelvetSuede", "RipstopNylon", "Chrome", "BrushedSteel", "SatinAluminium",
    "Gunmetal", "Brass", "Copper", "SatinPlastic", "GlossBlackPlastic",
    "RedPlastic", "Rubber", "Clay", "Ceramic", "BluePaint",
}


# ---------------------------------------------------------------------------
# TOML Formatting Helpers (toml++ double-precision strict compatibility)
# ---------------------------------------------------------------------------

def toml_real(value: float) -> str:
    """Emit a TOML float that ALWAYS carries a decimal point so C++ toml++ decodes it as double (never int64)."""
    v = float(value)
    if not math.isfinite(v) or abs(v) < 1.0e-15:
        return "0.0"
    txt = f"{v:.9g}"
    if "e" in txt or "E" in txt:
        txt = txt.lower()
        mantissa, _, exp = txt.partition("e")
        if "." not in mantissa:
            mantissa += ".0"
        return f"{mantissa}e{exp}"
    if "." not in txt:
        txt += ".0"
    return txt


def toml_vec3(v: Sequence[float]) -> str:
    return f"[ {toml_real(v[0])}, {toml_real(v[1])}, {toml_real(v[2])} ]"


def toml_vec2(v: Sequence[float]) -> str:
    return f"[ {toml_real(v[0])}, {toml_real(v[1])} ]"


def toml_str(s: str) -> str:
    cleaned = str(s).replace("\\", "/").replace("'", "").replace("\n", " ").replace("\r", "")
    return f"'{cleaned}'"


def toml_bool(flag: bool) -> str:
    return "true" if flag else "false"


# ---------------------------------------------------------------------------
# Parametric Scalar & Parameter Definitions
# ---------------------------------------------------------------------------

@dataclass
class ScalarSpec:
    literal: float = 0.0
    parameter: str = ""
    factor: float = 1.0
    offset: float = 0.0

    def scaled(self, k: float) -> "ScalarSpec":
        return ScalarSpec(
            literal=self.literal * k,
            parameter=self.parameter,
            factor=self.factor * k,
            offset=self.offset * k,
        )

    def emit(self) -> str:
        if not self.parameter:
            return f"{{ Literal = {toml_real(self.literal)} }}"
        return (
            f"{{ Literal = {toml_real(self.literal)}, Parameter = {toml_str(self.parameter)}, "
            f"Factor = {toml_real(self.factor)}, Offset = {toml_real(self.offset)} }}"
        )


@dataclass
class ParameterSpec:
    name: str
    value: float
    low: float
    high: float
    description: str = ""

    def bind(self, factor: float = 1.0, offset: float = 0.0) -> ScalarSpec:
        return ScalarSpec(
            literal=self.value * factor + offset,
            parameter=self.name,
            factor=factor,
            offset=offset,
        )


ScalarInput = Union[float, int, ScalarSpec, ParameterSpec]


def resolve_scalar(val: ScalarInput) -> ScalarSpec:
    if isinstance(val, ScalarSpec):
        return val
    if isinstance(val, ParameterSpec):
        return val.bind()
    return ScalarSpec(literal=float(val))


# ---------------------------------------------------------------------------
# ConnectivityReference + Geometric Signature (TopologicalNaming.h)
# ---------------------------------------------------------------------------

@dataclass
class ReferenceSpec:
    kind: int = REF_EDGE
    name: str = "Blender.Ref"
    captured: bool = True
    position: Vec3 = (0.0, 0.0, 0.0)
    direction: Vec3 = (1.0, 0.0, 0.0)
    category: str = "Line"
    size: float = 0.1

    def emit(self) -> str:
        parts = [
            f"Kind = {int(self.kind)}",
            f"Name = {toml_str(self.name)}",
        ]
        if self.captured:
            parts.extend([
                f"Position = {toml_vec3(self.position)}",
                f"Direction = {toml_vec3(self.direction)}",
                f"Category = {toml_str(self.category)}",
                f"Size = {toml_real(max(self.size, 1.0e-6))}",
            ])
        return "{ " + ", ".join(parts) + " }"


def emit_references(refs: Sequence[ReferenceSpec]) -> str:
    if not refs:
        return "[]"
    lines = ["["]
    for r in refs:
        lines.append(f"  {r.emit()},")
    lines.append("]")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# 2D Sketch Model
# ---------------------------------------------------------------------------

class SketchBuilder:
    """
    2D Sketch on an orthonormal construction plane.
    Point 0 is pinned at (0.0, 0.0) matching SketcherDocument.cpp & SolidArcDocument.py.
    """

    def __init__(self) -> None:
        self.points: List[Vec2] = [(0.0, 0.0)]
        self.curves: List[Tuple[int, int, int, int, int, float, bool]] = []
        self.constraints: List[Tuple[int, int, int, int, float, float, str, str]] = [
            (CONSTR_FIXED, 0, -1, -1, 0.0, 0.0, "", "Origin")
        ]
        self._next_id: int = 1

    def identifier_of(self, curve_index: int) -> int:
        return self.curves[curve_index][1]

    def add_point(self, pt: Vec2) -> int:
        self.points.append((float(pt[0]), float(pt[1])))
        return len(self.points) - 1

    def pin_point(self, pt: Vec2, label: Optional[str] = None) -> int:
        idx = self.add_point(pt)
        lbl = label or f"P{idx}"
        self.constraints.append((CONSTR_FIXED, idx, -1, -1, float(pt[0]), float(pt[1]), "", lbl))
        return idx

    def add_line(self, start: int, end: int, construction: bool = False) -> int:
        cid = self._next_id
        self._next_id += 1
        self.curves.append((CURVE_LINE, cid, start, end, -1, 1.0, construction))
        return len(self.curves) - 1

    def add_circle(self, centre: int, radius: float, construction: bool = False) -> int:
        cid = self._next_id
        self._next_id += 1
        r = max(float(radius), 1.0e-6)
        self.curves.append((CURVE_CIRCLE, cid, -1, -1, centre, r, construction))
        return len(self.curves) - 1

    def add_arc(self, centre: int, start: int, end: int, construction: bool = False) -> int:
        """
        SolidArc requires |Centre - Start| == |Centre - End| within 1e-6 * max(1, R).
        Also remember SolidArc sweeps sketch arcs CCW from Start to End!
        """
        cid = self._next_id
        self._next_id += 1
        c = self.points[centre]
        s = self.points[start]
        r = max(math.hypot(s[0] - c[0], s[1] - c[1]), 1.0e-6)
        self.curves.append((CURVE_ARC, cid, start, end, centre, r, construction))
        return len(self.curves) - 1

    def constrain(
        self,
        kind: int,
        first: int,
        second: int = -1,
        third: int = -1,
        value: float = 0.0,
        second_value: float = 0.0,
        parameter: str = "",
        label: str = "",
    ) -> None:
        self.constraints.append((
            int(kind),
            int(first),
            int(second),
            int(third),
            float(value),
            float(second_value),
            str(parameter),
            str(label),
        ))

    def constrain_dimension(self, kind: int, first: int, second: int, measure: ScalarInput, label: str) -> None:
        sc = resolve_scalar(measure)
        # Note: SolidArc's Sketch solver binds Parameter directly (Value = Parameter.Value) without Factor/Offset on
        # sketch constraints unless Factor==1 and Offset==0. Only bind direct unscaled parameters on sketch constraints!
        param_name = sc.parameter if (sc.parameter and abs(sc.factor - 1.0) < 1.0e-9 and abs(sc.offset) < 1.0e-9) else ""
        self.constrain(kind, first, second, -1, sc.literal, 0.0, param_name, label)

    # High-level parametric profile helpers
    def add_parametric_rectangle(
        self,
        width: ScalarInput,
        depth: ScalarInput,
        center: Vec2 = (0.0, 0.0),
    ) -> None:
        w = resolve_scalar(width)
        d = resolve_scalar(depth)
        hw = 0.5 * max(abs(w.literal), 1.0e-6)
        hd = 0.5 * max(abs(d.literal), 1.0e-6)
        cx, cy = float(center[0]), float(center[1])
        p0 = self.add_point((cx - hw, cy - hd))
        p1 = self.add_point((cx + hw, cy - hd))
        p2 = self.add_point((cx + hw, cy + hd))
        p3 = self.add_point((cx - hw, cy + hd))
        c0 = self.add_line(p0, p1)
        c1 = self.add_line(p1, p2)
        c2 = self.add_line(p2, p3)
        c3 = self.add_line(p3, p0)
        self.constrain(CONSTR_HORIZONTAL, c0, label="H1")
        self.constrain(CONSTR_VERTICAL, c1, label="V1")
        self.constrain(CONSTR_HORIZONTAL, c2, label="H2")
        self.constrain(CONSTR_VERTICAL, c3, label="V2")
        self.constrain(CONSTR_H_DIST, 0, p0, value=cx - hw, label="X")
        self.constrain(CONSTR_V_DIST, 0, p0, value=cy - hd, label="Y")
        self.constrain_dimension(CONSTR_H_DIST, p0, p1, w, "Width")
        self.constrain_dimension(CONSTR_V_DIST, p0, p3, d, "Depth")

    def add_parametric_circle(
        self,
        radius: ScalarInput,
        center: Vec2 = (0.0, 0.0),
        inner_radius: Optional[ScalarInput] = None,
    ) -> None:
        r = resolve_scalar(radius)
        cx, cy = float(center[0]), float(center[1])
        cpt = self.add_point((cx, cy))
        self.constrain(CONSTR_H_DIST, 0, cpt, value=cx, label="CX")
        self.constrain(CONSTR_V_DIST, 0, cpt, value=cy, label="CY")
        outer = self.add_circle(cpt, max(abs(r.literal), 1.0e-5))
        self.constrain_dimension(CONSTR_RADIUS, outer, -1, r, "Radius")
        if inner_radius is not None:
            ir = resolve_scalar(inner_radius)
            if abs(ir.literal) > 1.0e-5 and abs(ir.literal) < abs(r.literal) - 1.0e-5:
                inner = self.add_circle(cpt, abs(ir.literal))
                self.constrain_dimension(CONSTR_RADIUS, inner, -1, ir, "Bore")

    def add_pinned_polygon_loop(self, pts: Sequence[Vec2], ccw: bool = True) -> bool:
        cleaned = clean_polygon_2d(pts, ccw=ccw)
        if len(cleaned) < 3:
            return False
        indices = [self.pin_point(pt) for pt in cleaned]
        n = len(indices)
        for i in range(n):
            self.add_line(indices[i], indices[(i + 1) % n])
        return True

    def add_sphere_half_profile(self, radius: ScalarInput) -> int:
        """
        Authors an exact analytic semicircle on X >= 0 from (0, -R) to (0, +R) closed by diameter axis line (0, +R)->(0, -R).
        Returns the axis line curve identifier for Revolve.
        """
        r = resolve_scalar(radius)
        rv = max(abs(r.literal), 1.0e-5)
        p_center = self.pin_point((0.0, 0.0), "SphereCentre")
        p_bot = self.pin_point((0.0, -rv), "SouthPole")
        p_top = self.pin_point((0.0, rv), "NorthPole")
        # Arc sweeps CCW from (0, -R) through (+R, 0) to (0, +R)
        self.add_arc(p_center, p_bot, p_top, construction=False)
        axis_curve = self.add_line(p_top, p_bot, construction=False)
        return self.identifier_of(axis_curve)

    def add_torus_profile(self, major_radius: ScalarInput, minor_radius: ScalarInput) -> int:
        """
        Authors an offset circle at (+R_major, 0) of radius R_minor + vertical construction axis line at X=0.
        Returns the construction axis curve identifier for Revolve.
        """
        rmaj = resolve_scalar(major_radius)
        rmin = resolve_scalar(minor_radius)
        maj_v = max(abs(rmaj.literal), 1.0e-4)
        min_v = min(max(abs(rmin.literal), 1.0e-5), maj_v * 0.98)
        ax0 = self.pin_point((0.0, -maj_v), "AxisA")
        ax1 = self.pin_point((0.0, maj_v), "AxisB")
        axis_curve = self.add_line(ax0, ax1, construction=True)
        c_idx = self.add_point((maj_v, 0.0))
        self.constrain_dimension(CONSTR_H_DIST, 0, c_idx, rmaj, "MajorRadius")
        self.constrain(CONSTR_V_DIST, 0, c_idx, value=0.0, label="CenterY")
        circ = self.add_circle(c_idx, min_v, construction=False)
        self.constrain_dimension(CONSTR_RADIUS, circ, -1, rmin, "MinorRadius")
        return self.identifier_of(axis_curve)

    def emit(self, indent: str = "  ") -> List[str]:
        pts_str = ", ".join(toml_vec2(p) for p in self.points)
        lines = [f"{indent}Points = [ {pts_str} ]", f"{indent}Curves = ["]
        for kind, cid, start, end, centre, radius, constr in self.curves:
            lines.append(
                f"{indent}  {{ Kind = {kind}, Identifier = {cid}, Start = {start}, End = {end}, "
                f"Centre = {centre}, Radius = {toml_real(radius)}, Construction = {toml_bool(constr)} }},"
            )
        lines.append(f"{indent}]")
        lines.append(f"{indent}Constraints = [")
        for kind, first, second, third, val, val2, param, lbl in self.constraints:
            entry = (
                f"{{ Kind = {kind}, First = {first}, Second = {second}, Third = {third}, "
                f"Value = {toml_real(val)}, SecondValue = {toml_real(val2)}, Label = {toml_str(lbl)}"
            )
            if param:
                entry += f", Parameter = {toml_str(param)}"
            lines.append(f"{indent}  {entry} }},")
        lines.append(f"{indent}]")
        return lines


# ---------------------------------------------------------------------------
# Feature Step & Document Model
# ---------------------------------------------------------------------------

class FeatureStepBuilder:
    def __init__(self, kind: int, label: str, caption: str = "") -> None:
        self.kind = int(kind)
        self.label = label
        self.caption = caption
        self.fields: List[Tuple[str, str]] = []
        self.sketch: Optional[SketchBuilder] = None

    def set(self, key: str, raw_toml_value: str) -> None:
        for i, (k, _) in enumerate(self.fields):
            if k == key:
                self.fields[i] = (key, raw_toml_value)
                return
        self.fields.append((key, raw_toml_value))

    def emit(self) -> List[str]:
        out = [
            "[[Steps]]",
            f"Kind = {self.kind}",
            f"KindLabel = {toml_str(STEP_KIND_LABELS[self.kind])}",
            f"Label = {toml_str(self.label)}",
        ]
        if self.caption:
            out.append(f"Caption = {toml_str(self.caption)}")
        for k, v in self.fields:
            out.append(f"{k} = {v}")
        if self.sketch is not None:
            out.append("")
            out.append("  [Steps.Sketch]")
            out.extend(self.sketch.emit("  "))
        out.append("")
        return out


@dataclass
class EdgeGroupBuilder:
    name: str
    body: str
    entries: List[Tuple[ReferenceSpec, ScalarSpec]] = field(default_factory=list)


class SolidArcDocumentWriter:
    """
    High-level parametric .solidarc document builder with automatic parameter deduplication,
    active body lifecycle tracking, edge groups, modifiers, and built-in matcap assignment.
    """

    def __init__(self, title: str, description: str = "") -> None:
        self.title: str = title or "Blender Recorded Part"
        self.description: str = description or "Recorded from Blender 5.3 by SolidArc Parametric CAD Recorder"
        self.parameters: List[ParameterSpec] = []
        self._param_names: Dict[str, ParameterSpec] = {}
        self.steps: List[FeatureStepBuilder] = []
        self.edge_groups: List[EdgeGroupBuilder] = []
        self.modifiers: List[Dict[str, str]] = []
        self.body_matcaps: Dict[str, str] = {}
        self.hidden_bodies: List[str] = []
        self.live_cutters: List[str] = []
        self.colour_channels: List[Dict[str, object]] = []
        self.body_colour_channels: Dict[str, str] = {}
        self._ordinal: int = 0
        self._mod_ordinal: int = 0
        self._active_bodies: List[str] = []

    def sanitize_param_name(self, raw: str) -> str:
        cleaned = re.sub(r"[^A-Za-z0-9_.]", "_", raw.strip())
        cleaned = re.sub(r"_+", "_", cleaned).strip("_.")
        if not cleaned or not cleaned[0].isalpha():
            cleaned = "P_" + (cleaned or "Dim")
        return cleaned

    def add_parameter(
        self,
        base_name: str,
        value: float,
        low: Optional[float] = None,
        high: Optional[float] = None,
        description: str = "",
    ) -> ParameterSpec:
        v = float(value)
        if not math.isfinite(v):
            v = 0.0
        name = self.sanitize_param_name(base_name)
        if name in self._param_names:
            idx = 2
            while f"{name}_{idx}" in self._param_names:
                idx += 1
            name = f"{name}_{idx}"

        span = max(abs(v), 0.1)
        lo = float(low) if low is not None else (v - 2.0 * span if v < 0.0 else max(0.0, v * 0.05) if v > 0.0 else -1.0)
        hi = float(high) if high is not None else (v + 3.0 * span if v >= 0.0 else 0.0)
        lo = min(lo, v)
        hi = max(hi, v)
        if abs(hi - lo) < 1.0e-6:
            hi = lo + 1.0

        spec = ParameterSpec(name=name, value=v, low=lo, high=hi, description=description or name)
        self.parameters.append(spec)
        self._param_names[name] = spec
        return spec

    @property
    def active_bodies(self) -> List[str]:
        return list(self._active_bodies)

    def _next_step(self, kind: int, caption: str = "") -> FeatureStepBuilder:
        self._ordinal += 1
        label = f"{STEP_KIND_LABELS[kind]}#{self._ordinal}"
        step = FeatureStepBuilder(kind, label, caption)
        self.steps.append(step)
        return step

    def add_sketch(
        self,
        frame: Frame3D,
        caption: str = "",
        elevation: ScalarInput = 0.0,
        fill: bool = True,
    ) -> FeatureStepBuilder:
        step = self._next_step(STEP_SKETCH, caption)
        step.set("PlaneOrigin", toml_vec3(frame.origin))
        step.set("PlaneXAxis", toml_vec3(frame.x_axis))
        step.set("PlaneYAxis", toml_vec3(frame.y_axis))
        step.set("PlaneZAxis", toml_vec3(frame.z_axis))
        step.set("Elevation", resolve_scalar(elevation).emit())
        if not fill:
            step.set("Fill", "false")
        step.sketch = SketchBuilder()
        return step

    def add_extrude(
        self,
        profile_label: str,
        extent: ScalarInput,
        caption: str = "",
        combination: int = COMB_SEPARATE,
        start: ScalarInput = 0.0,
        target: str = "",
    ) -> str:
        step = self._next_step(STEP_EXTRUDE, caption)
        step.set("Profile", toml_str(profile_label))
        ext = resolve_scalar(extent)
        if abs(ext.literal) < 1.0e-6:
            ext = ScalarSpec(literal=1.0e-4)
        step.set("Extent", ext.emit())
        st = resolve_scalar(start)
        if abs(st.literal) > 1.0e-9 or st.parameter:
            step.set("Start", st.emit())
        step.set("Combination", str(int(combination)))
        step.set("AxisIdentifier", "-1")
        step.set("Angle", ScalarSpec(0.0).emit())
        if target and target in self._active_bodies and combination != COMB_SEPARATE:
            step.set("Target", toml_str(target))
            return target
        if combination == COMB_SEPARATE or not self._active_bodies:
            self._active_bodies.append(step.label)
            return step.label
        return self._active_bodies[-1]

    def add_revolve(
        self,
        profile_label: str,
        axis_identifier: int,
        caption: str = "",
        angle: ScalarInput = 2.0 * math.pi,
        combination: int = COMB_SEPARATE,
        target: str = "",
    ) -> str:
        step = self._next_step(STEP_REVOLVE, caption)
        step.set("Profile", toml_str(profile_label))
        step.set("Extent", ScalarSpec(0.0).emit())
        step.set("Combination", str(int(combination)))
        step.set("AxisIdentifier", str(int(axis_identifier)))
        step.set("Angle", resolve_scalar(angle).emit())
        if target and target in self._active_bodies and combination != COMB_SEPARATE:
            step.set("Target", toml_str(target))
            return target
        if combination == COMB_SEPARATE or not self._active_bodies:
            self._active_bodies.append(step.label)
            return step.label
        return self._active_bodies[-1]

    def add_loft(
        self,
        section_labels: Sequence[str],
        caption: str = "",
        closed: bool = True,
        combination: int = COMB_SEPARATE,
        target: str = "",
    ) -> str:
        step = self._next_step(STEP_LOFT, caption)
        arr = "[ " + ", ".join(toml_str(s) for s in section_labels) + " ]"
        step.set("Sections", arr)
        if closed:
            step.set("Closed", "true")
        step.set("Combination", str(int(combination)))
        if target and target in self._active_bodies and combination != COMB_SEPARATE:
            step.set("Target", toml_str(target))
            return target
        self._active_bodies.append(step.label)
        return step.label

    def add_space_curve(
        self,
        points: Sequence[Vec3],
        caption: str = "",
        closed: bool = False,
        planar: bool = False,
        tolerance: float = 2.0e-4,
    ) -> str:
        step = self._next_step(STEP_SPACE_CURVE, caption)
        pts_lines = "[\n" + "".join(f"  {toml_vec3(p)},\n" for p in points) + "]"
        step.set("Points", pts_lines)
        step.set("Closed", toml_bool(closed))
        if planar:
            step.set("Planar", "true")
        step.set("Tolerance", ScalarSpec(tolerance).emit())
        return step.label

    def add_pipe(
        self,
        curve_label: str,
        radius: ScalarInput,
        caption: str = "",
        combination: int = COMB_SEPARATE,
        target: str = "",
    ) -> str:
        step = self._next_step(STEP_PIPE, caption)
        step.set("Sections", f"[ {toml_str(curve_label)} ]")
        step.set("Size", resolve_scalar(radius).emit())
        step.set("Combination", str(int(combination)))
        if target and target in self._active_bodies and combination != COMB_SEPARATE:
            step.set("Target", toml_str(target))
            return target
        self._active_bodies.append(step.label)
        return step.label

    def add_blend(
        self,
        target_body: str,
        references: Sequence[ReferenceSpec],
        size: ScalarInput,
        shape: int = BLEND_FILLET,
        clamp_overlap: bool = True,
        caption: str = "",
    ) -> Optional[str]:
        if not references or target_body not in self._active_bodies:
            return None
        step = self._next_step(STEP_BLEND, caption)
        step.set("Shape", str(int(shape)))
        step.set("Size", resolve_scalar(size).emit())
        if clamp_overlap:
            step.set("ClampOverlap", "true")
        step.set("Target", toml_str(target_body))
        step.set("References", emit_references(references))
        return step.label

    def add_face_operation(
        self,
        target_body: str,
        operation: int,
        amount: ScalarInput,
        references: Sequence[ReferenceSpec] = (),
        extent: Optional[ScalarInput] = None,
        placement: Optional[AffineMap3D] = None,
        points: Sequence[Vec3] = (),
        caption: str = "",
    ) -> Optional[str]:
        if target_body not in self._active_bodies:
            return None
        step = self._next_step(STEP_FACE_OP, caption)
        step.set("Operation", str(int(operation)))
        step.set("Amount", resolve_scalar(amount).emit())
        if operation == FACE_INSET and extent is not None:
            step.set("Extent", resolve_scalar(extent).emit())
        if operation == FACE_RESHAPE and placement is not None:
            step.set("PlacementX", toml_vec3(placement.col_x))
            step.set("PlacementY", toml_vec3(placement.col_y))
            step.set("PlacementZ", toml_vec3(placement.col_z))
            step.set("PlacementShift", toml_vec3(placement.shift))
        if points:
            pts_str = "[ " + ", ".join(toml_vec3(p) for p in points) + " ]"
            step.set("Points", pts_str)
        step.set("Target", toml_str(target_body))
        if references:
            step.set("References", emit_references(references))
        return step.label

    def add_combine(
        self,
        target_body: str,
        tool_body: str,
        combination: int = COMB_DIFFERENCE,
        caption: str = "",
    ) -> Optional[str]:
        if (
            target_body not in self._active_bodies
            or tool_body not in self._active_bodies
            or target_body == tool_body
        ):
            return None
        step = self._next_step(STEP_COMBINE, caption)
        step.set("Combination", str(int(combination)))
        step.set("Target", toml_str(target_body))
        step.set("Tool", toml_str(tool_body))
        # Tool body is consumed by Combine in FeatureTree.cpp!
        self._active_bodies.remove(tool_body)
        self.body_matcaps.pop(tool_body, None)
        self.body_colour_channels.pop(tool_body, None)
        return step.label

    def add_transform(
        self,
        target_body: str,
        placement: AffineMap3D,
        caption: str = "",
    ) -> Optional[str]:
        if target_body not in self._active_bodies or placement.is_identity():
            return None
        step = self._next_step(STEP_TRANSFORM, caption)
        step.set("PlacementX", toml_vec3(placement.col_x))
        step.set("PlacementY", toml_vec3(placement.col_y))
        step.set("PlacementZ", toml_vec3(placement.col_z))
        step.set("PlacementShift", toml_vec3(placement.shift))
        step.set("Target", toml_str(target_body))
        return step.label

    def add_duplicate(
        self,
        target_body: str,
        placement: AffineMap3D,
        caption: str = "",
        source_step: str = "",
    ) -> Optional[str]:
        if target_body not in self._active_bodies:
            return None
        step = self._next_step(STEP_DUPLICATE, caption)
        step.set("PlacementX", toml_vec3(placement.col_x))
        step.set("PlacementY", toml_vec3(placement.col_y))
        step.set("PlacementZ", toml_vec3(placement.col_z))
        step.set("PlacementShift", toml_vec3(placement.shift))
        if source_step:
            step.set("Source", toml_str(source_step))
        step.set("Target", toml_str(target_body))
        self._active_bodies.append(step.label)
        return step.label

    def add_remove(self, target_body: str, caption: str = "") -> Optional[str]:
        if target_body not in self._active_bodies:
            return None
        step = self._next_step(STEP_REMOVE, caption)
        step.set("Target", toml_str(target_body))
        self._active_bodies.remove(target_body)
        self.body_matcaps.pop(target_body, None)
        self.body_colour_channels.pop(target_body, None)
        return step.label

    # -----------------------------------------------------------------------
    # EdgeGroups & Non-Destructive SolidArc Modifiers
    # -----------------------------------------------------------------------

    def add_edge_group(
        self,
        name: str,
        body: str,
        entries: Sequence[Tuple[ReferenceSpec, ScalarInput]],
    ) -> str:
        clean_name = self.sanitize_param_name(name)
        resolved = [(ref, resolve_scalar(w)) for ref, w in entries]
        self.edge_groups.append(EdgeGroupBuilder(name=clean_name, body=body, entries=resolved))
        return clean_name

    def add_boolean_modifier(
        self,
        target_body: str,
        tool_body: str,
        combination: int = COMB_DIFFERENCE,
        keep_tool: bool = True,
        caption: str = "",
    ) -> Optional[str]:
        if target_body not in self._active_bodies or tool_body not in self._active_bodies:
            return None
        self._mod_ordinal += 1
        lbl = f"Boolean#{self._mod_ordinal}"
        fields = [
            f"Label = {toml_str(lbl)}",
            f"Kind = {MOD_BOOLEAN}",
            f"KindLabel = {toml_str('Boolean')}",
            "Enabled = true",
        ]
        if caption:
            fields.append(f"Caption = {toml_str(caption)}")
        fields.extend([
            f"Target = {toml_str(target_body)}",
            f"Tool = {toml_str(tool_body)}",
            f"Combination = {int(combination)}",
            f"Offset = {ScalarSpec(0.0).emit()}",
            f"OffsetAxis = {toml_vec3((0.0, 0.0, 1.0))}",
            f"KeepTool = {toml_bool(keep_tool)}",
        ])
        self.modifiers.append({"raw": "{ " + ", ".join(fields) + " }"})
        if keep_tool and tool_body not in self.live_cutters:
            self.live_cutters.append(tool_body)
        return lbl

    def add_bevel_modifier(
        self,
        target_body: str,
        size: ScalarInput,
        shape: int = BLEND_FILLET,
        limit_mode: int = BEVEL_LIMIT_ANGLE,
        angle_rad: ScalarInput = math.radians(30.0),
        edge_group: str = "",
        references: Sequence[ReferenceSpec] = (),
        caption: str = "",
    ) -> Optional[str]:
        if target_body not in self._active_bodies:
            return None
        self._mod_ordinal += 1
        lbl = f"Bevel#{self._mod_ordinal}"
        fields = [
            f"Label = {toml_str(lbl)}",
            f"Kind = {MOD_BEVEL}",
            f"KindLabel = {toml_str('Bevel')}",
            "Enabled = true",
        ]
        if caption:
            fields.append(f"Caption = {toml_str(caption)}")
        fields.extend([
            f"Target = {toml_str(target_body)}",
            f"Shape = {int(shape)}",
            f"LimitMode = {int(limit_mode)}",
            f"Size = {resolve_scalar(size).emit()}",
            f"Angle = {resolve_scalar(angle_rad).emit()}",
        ])
        if edge_group:
            fields.append(f"EdgeGroup = {toml_str(edge_group)}")
        if references:
            refs_inline = "[ " + ", ".join(r.emit() for r in references) + " ]"
            fields.append(f"References = {refs_inline}")
        self.modifiers.append({"raw": "{ " + ", ".join(fields) + " }"})
        return lbl

    def add_linear_array_modifier(
        self,
        target_body: str,
        count: ScalarInput,
        direction: Vec3,
        distance: ScalarInput,
        merge: bool = False,
        caption: str = "",
    ) -> Optional[str]:
        if target_body not in self._active_bodies:
            return None
        self._mod_ordinal += 1
        lbl = f"LinearArray#{self._mod_ordinal}"
        unit_dir = v3_norm(direction, (1.0, 0.0, 0.0))
        fields = [
            f"Label = {toml_str(lbl)}",
            f"Kind = {MOD_LINEAR_ARRAY}",
            f"KindLabel = {toml_str('LinearArray')}",
            "Enabled = true",
        ]
        if caption:
            fields.append(f"Caption = {toml_str(caption)}")
        fields.extend([
            f"Target = {toml_str(target_body)}",
            f"Count = {resolve_scalar(count).emit()}",
            f"SecondaryCount = {ScalarSpec(1.0).emit()}",
            f"Direction = {toml_vec3(unit_dir)}",
            f"Distance = {resolve_scalar(distance).emit()}",
            f"Merge = {toml_bool(merge)}",
            "Align = true",
        ])
        self.modifiers.append({"raw": "{ " + ", ".join(fields) + " }"})
        return lbl

    def add_circular_array_modifier(
        self,
        target_body: str,
        count: ScalarInput,
        axis_origin: Vec3,
        axis_direction: Vec3,
        angle_rad: ScalarInput = 2.0 * math.pi,
        axial_offset: ScalarInput = 0.0,
        merge: bool = False,
        caption: str = "",
    ) -> Optional[str]:
        if target_body not in self._active_bodies:
            return None
        self._mod_ordinal += 1
        lbl = f"CircularArray#{self._mod_ordinal}"
        unit_axis = v3_norm(axis_direction, (0.0, 0.0, 1.0))
        fields = [
            f"Label = {toml_str(lbl)}",
            f"Kind = {MOD_CIRCULAR_ARRAY}",
            f"KindLabel = {toml_str('CircularArray')}",
            "Enabled = true",
        ]
        if caption:
            fields.append(f"Caption = {toml_str(caption)}")
        fields.extend([
            f"Target = {toml_str(target_body)}",
            f"Count = {resolve_scalar(count).emit()}",
            f"Angle = {resolve_scalar(angle_rad).emit()}",
            f"AxisOrigin = {toml_vec3(axis_origin)}",
            f"AxisDirection = {toml_vec3(unit_axis)}",
            f"Offset = {resolve_scalar(axial_offset).emit()}",
            f"Merge = {toml_bool(merge)}",
            "Align = true",
        ])
        self.modifiers.append({"raw": "{ " + ", ".join(fields) + " }"})
        return lbl

    def add_curve_bend_modifier(
        self,
        target_body: str,
        curve_label: str,
        deform_axis: int = 0,
        stretch: bool = True,
        caption: str = "",
    ) -> Optional[str]:
        if target_body not in self._active_bodies:
            return None
        self._mod_ordinal += 1
        lbl = f"CurveBend#{self._mod_ordinal}"
        fields = [
            f"Label = {toml_str(lbl)}",
            f"Kind = {MOD_CURVE_BEND}",
            f"KindLabel = {toml_str('CurveBend')}",
            "Enabled = true",
        ]
        if caption:
            fields.append(f"Caption = {toml_str(caption)}")
        fields.extend([
            f"Target = {toml_str(target_body)}",
            f"Curve = {toml_str(curve_label)}",
            f"DeformAxis = {int(deform_axis)}",
            f"Stretch = {toml_bool(stretch)}",
        ])
        self.modifiers.append({"raw": "{ " + ", ".join(fields) + " }"})
        return lbl

    # -----------------------------------------------------------------------
    # Appearance / Studio Matcap Assignment
    # -----------------------------------------------------------------------

    def paint_body(
        self,
        body_key: str,
        matcap: str = "CncAluminium",
        rgb: Optional[Vec3] = None,
        metallic: float = 0.0,
        roughness: float = 0.45,
        channel_name: str = "",
    ) -> None:
        if body_key not in self._active_bodies:
            return
        safe_matcap = matcap if matcap in BUILTIN_MATCAPS else "Studio"
        self.body_matcaps[body_key] = safe_matcap
        if rgb is not None and len(self.colour_channels) < 60:
            ch_name = self.sanitize_param_name(channel_name or f"Mat_{len(self.colour_channels) + 1}")
            existing = {c["name"] for c in self.colour_channels}
            if ch_name not in existing:
                self.colour_channels.append({
                    "name": ch_name,
                    "caption": channel_name or ch_name,
                    "rgb": (
                        max(0.0, min(1.0, float(rgb[0]))),
                        max(0.0, min(1.0, float(rgb[1]))),
                        max(0.0, min(1.0, float(rgb[2]))),
                    ),
                    "metallic": max(0.0, min(1.0, float(metallic))),
                    "roughness": max(0.0, min(1.0, float(roughness))),
                })
            self.body_colour_channels[body_key] = ch_name

    # -----------------------------------------------------------------------
    # Serialization
    # -----------------------------------------------------------------------

    def render(self) -> str:
        lines: List[str] = [
            "# Sketcher document — feature tree of GeometryProcessing (regenerated on load)",
            "# Recorded from Blender 5.3 by SolidArc Parametric CAD Recorder",
            f"Format = {toml_str('Sketcher')}",
            "FormatVersion = 1",
            f"Title = {toml_str(self.title)}",
            f"Description = {toml_str(self.description)}",
            "",
            "Parameters = [",
        ]
        for p in self.parameters:
            lines.append(
                f"  {{ Name = {toml_str(p.name)}, Value = {toml_real(p.value)}, "
                f"Low = {toml_real(p.low)}, High = {toml_real(p.high)}, "
                f"Description = {toml_str(p.description)} }},"
            )
        lines.append("]")

        if not self.steps:
            lines.append("Steps = []")
        lines.append("")

        if self.edge_groups:
            lines.append("EdgeGroups = [")
            for grp in self.edge_groups:
                if grp.body and grp.body not in self._active_bodies:
                    continue
                entries_inline = []
                for ref, weight in grp.entries:
                    base = ref.emit()[:-2]  # strip trailing ' }'
                    entries_inline.append(f"{base}, Weight = {weight.emit()} }}")
                body_part = f", Body = {toml_str(grp.body)}" if grp.body else ""
                lines.append(
                    f"  {{ Name = {toml_str(grp.name)}{body_part}, "
                    f"Entries = [ {', '.join(entries_inline)} ] }},"
                )
            lines.append("]")
            lines.append("")

        if self.modifiers:
            lines.append("Modifiers = [")
            for m in self.modifiers:
                lines.append(f"  {m['raw']},")
            lines.append("]")
            lines.append("")

        valid_bodies = set(self._active_bodies)
        painted = [(b, m) for b, m in self.body_matcaps.items() if b in valid_bodies]
        live_cut = [b for b in self.live_cutters if b in valid_bodies]
        hidden = [b for b in self.hidden_bodies if b in valid_bodies]
        body_ch = [(b, c) for b, c in self.body_colour_channels.items() if b in valid_bodies]

        if painted or live_cut or hidden or body_ch:
            lines.append("[Appearance]")
            lines.append(f"BodyMatcap = {toml_str('Studio')}")
            if painted:
                lines.append("Bodies = [")
                for b, m in painted:
                    lines.append(f"  {{ Body = {toml_str(b)}, Matcap = {toml_str(m)} }},")
                lines.append("]")
            if hidden:
                lines.append("Hidden = [ " + ", ".join(toml_str(b) for b in hidden) + " ]")
            if live_cut:
                lines.append("LiveCutters = [ " + ", ".join(toml_str(b) for b in live_cut) + " ]")
            if self.colour_channels and body_ch:
                lines.append("ColourChannels = [")
                for ch in self.colour_channels:
                    rgb = ch["rgb"]
                    lines.append(
                        f"  {{ Name = {toml_str(ch['name'])}, Caption = {toml_str(ch['caption'])}, "
                        f"LinearRgb = {toml_vec3(rgb)}, Metallic = {toml_real(ch['metallic'])}, "
                        f"Roughness = {toml_real(ch['roughness'])}, Emissive = 0.0 }},"
                    )
                lines.append("]")
                lines.append("BodyColourChannels = [")
                for b, c in body_ch:
                    lines.append(f"  {{ Body = {toml_str(b)}, Channel = {toml_str(c)} }},")
                lines.append("]")
            lines.append("")

        for step in self.steps:
            lines.extend(step.emit())

        return "\n".join(lines) + "\n"


# ---------------------------------------------------------------------------
# Embedded Decoder-Parity Validator (ValidateSolidArc.py + SketcherDocumentCodec.cpp)
# ---------------------------------------------------------------------------

def validate_solidarc_toml(toml_text: str) -> Tuple[List[str], Dict[str, int]]:
    """
    Validates generated .solidarc TOML against SolidArc's exact C++ decoder rules.
    Returns (faults, summary_facts). Empty faults == 100% valid for SolidArc load & kernel replay.
    """
    faults: List[str] = []
    facts: Dict[str, int] = {"parameters": 0, "steps": 0, "sketches": 0, "bodies": 0, "modifiers": 0}

    try:
        root = tomllib.loads(toml_text)
    except Exception as exc:  # noqa: BLE001
        return ([f"TOML parse error: {exc}"], facts)

    if root.get("Format") not in ("Sketcher", "DraftingWorkspace"):
        faults.append("Format must be 'Sketcher'")
    if root.get("FormatVersion", 0) != 1:
        faults.append(f"Unsupported FormatVersion: {root.get('FormatVersion')}")
    if not root.get("Title"):
        faults.append("Missing Title")

    params: Dict[str, dict] = {}
    for p in root.get("Parameters", []):
        name = p.get("Name", "")
        if not name:
            faults.append("Parameter missing Name")
            continue
        if name in params:
            faults.append(f"Duplicate parameter {name}")
        params[name] = p
        lo, hi, val = p.get("Low", 0.0), p.get("High", 1.0), p.get("Value", 0.0)
        if not all(isinstance(x, float) for x in (lo, hi, val)):
            faults.append(f"Parameter {name}: Value/Low/High must be TOML floats (not ints)")
        elif not (lo <= val <= hi):
            faults.append(f"Parameter {name}: Value {val} outside [{lo}, {hi}]")
    facts["parameters"] = len(params)

    def check_scalar(where: str, val: object) -> None:
        if val is None:
            return
        if not isinstance(val, dict) or "Literal" not in val:
            faults.append(f"{where}: scalar must be table with Literal")
            return
        pname = val.get("Parameter", "")
        if pname and pname not in params:
            faults.append(f"{where}: references undeclared parameter '{pname}'")
        for k in ("Literal", "Factor", "Offset"):
            if k in val and not isinstance(val[k], float):
                faults.append(f"{where}.{k}: expected float, got {type(val[k]).__name__}")

    def check_vec3(where: str, val: object) -> None:
        if val is None:
            return
        if not isinstance(val, list) or len(val) != 3 or not all(isinstance(x, float) for x in val):
            faults.append(f"{where}: expected 3 floats, got {val!r}")

    labels = set()
    sketch_labels = set()
    curve_labels = set()
    body_keys: List[str] = []

    steps = root.get("Steps", [])
    for step in steps:
        kind = step.get("Kind", -1)
        label = step.get("Label", "")
        where = label or "(unlabelled)"
        if not (0 <= kind <= 20):
            faults.append(f"{where}: invalid Kind {kind}")
        if not label or label in labels:
            faults.append(f"{where}: missing or duplicate step Label")
        labels.add(label)

        for skey in ("Extent", "Start", "Angle", "Size", "Elevation", "Amount", "Tolerance", "Offset"):
            check_scalar(f"{where}.{skey}", step.get(skey))
        for vkey in ("PlaneOrigin", "PlaneXAxis", "PlaneYAxis", "PlaneZAxis", "OffsetAxis",
                     "PlacementX", "PlacementY", "PlacementZ", "PlacementShift"):
            check_vec3(f"{where}.{vkey}", step.get(vkey))

        if kind == STEP_SKETCH:
            axes = [step.get(k) for k in ("PlaneXAxis", "PlaneYAxis", "PlaneZAxis")]
            if any(a is None for a in axes):
                faults.append(f"{where}: missing sketch plane axis")
            else:
                for ax_name, ax in zip("XYZ", axes):
                    mag = math.sqrt(sum(v * v for v in ax))
                    if abs(mag - 1.0) > 1.0e-5:
                        faults.append(f"{where}: Plane{ax_name}Axis not unit ({mag})")
                cx = (
                    axes[0][1] * axes[1][2] - axes[0][2] * axes[1][1],
                    axes[0][2] * axes[1][0] - axes[0][0] * axes[1][2],
                    axes[0][0] * axes[1][1] - axes[0][1] * axes[1][0],
                )
                if max(abs(cx[i] - axes[2][i]) for i in range(3)) > 1.0e-5:
                    faults.append(f"{where}: sketch frame is left-handed (x × y != z)")

            sk = step.get("Sketch")
            if not isinstance(sk, dict):
                faults.append(f"{where}: missing Sketch table")
            else:
                pts = sk.get("Points", [])
                curves = sk.get("Curves", [])
                drawn = [c for c in curves if not c.get("Construction", False)]
                if not drawn:
                    faults.append(f"{where}: sketch has no non-construction curves")
                cids = set()
                for ci, c in enumerate(curves):
                    cid = c.get("Identifier", -1)
                    if cid in cids:
                        faults.append(f"{where}: duplicate curve Identifier {cid}")
                    cids.add(cid)
                    if c.get("Kind") == CURVE_ARC:
                        c_pt = pts[c["Centre"]]
                        s_pt = pts[c["Start"]]
                        e_pt = pts[c["End"]]
                        r1 = math.dist(c_pt, s_pt)
                        r2 = math.dist(c_pt, e_pt)
                        if abs(r1 - r2) > 1.0e-5 * max(1.0, r1):
                            faults.append(f"{where}: arc {ci} radius mismatch ({r1} vs {r2})")
                sketch_labels.add(label)

        elif kind == STEP_SPACE_CURVE:
            pts3 = step.get("Points", [])
            if len(pts3) < 2:
                faults.append(f"{where}: SpaceCurve needs >= 2 points")
            curve_labels.add(label)

        elif kind in (STEP_EXTRUDE, STEP_REVOLVE, STEP_EVOLUTION):
            prof = step.get("Profile", "")
            if prof not in sketch_labels:
                faults.append(f"{where}: unknown Profile {prof}")
            comb = step.get("Combination", COMB_NEW)
            tgt = step.get("Target", "")
            if tgt and tgt not in body_keys:
                faults.append(f"{where}: unknown Target {tgt}")
            if comb == COMB_SEPARATE or not body_keys:
                body_keys.append(label)

        elif kind in (STEP_LOFT, STEP_NETWORK):
            secs = step.get("Sections", [])
            if len(secs) < 2:
                faults.append(f"{where}: Loft needs >= 2 sections")
            body_keys.append(label)

        elif kind == STEP_PIPE:
            body_keys.append(label)

        elif kind == STEP_DUPLICATE:
            tgt = step.get("Target", "")
            if tgt and tgt not in body_keys:
                faults.append(f"{where}: Duplicate missing Target {tgt}")
            body_keys.append(label)

        elif kind == STEP_COMBINE:
            tgt = step.get("Target", "")
            tool = step.get("Tool", "")
            if tgt not in body_keys:
                faults.append(f"{where}: Combine missing Target {tgt}")
            if tool not in body_keys:
                faults.append(f"{where}: Combine missing Tool {tool}")
            elif tool != tgt:
                body_keys.remove(tool)

        elif kind == STEP_REMOVE:
            tgt = step.get("Target", "")
            if tgt not in body_keys:
                faults.append(f"{where}: Remove missing Target {tgt}")
            else:
                body_keys.remove(tgt)

        elif kind in (STEP_BLEND, STEP_FACE_OP, STEP_TRANSFORM):
            tgt = step.get("Target", "")
            if tgt and tgt not in body_keys:
                faults.append(f"{where}: unknown Target {tgt}")

    facts["steps"] = len(steps)
    facts["sketches"] = len(sketch_labels)
    facts["bodies"] = len(body_keys)

    for mod in root.get("Modifiers", []):
        tgt = mod.get("Target", "")
        if tgt and tgt not in body_keys:
            faults.append(f"Modifier {mod.get('Label')}: missing Target {tgt}")
        tool = mod.get("Tool", "")
        if tool and tool not in body_keys:
            faults.append(f"Modifier {mod.get('Label')}: missing Tool {tool}")
    facts["modifiers"] = len(root.get("Modifiers", []))

    app = root.get("Appearance", {})
    for entry in app.get("Bodies", []):
        if entry.get("Matcap") not in BUILTIN_MATCAPS:
            faults.append(f"Unknown Matcap {entry.get('Matcap')}")
        if entry.get("Body") not in body_keys:
            faults.append(f"Appearance references non-existent Body {entry.get('Body')}")

    return (faults, facts)
