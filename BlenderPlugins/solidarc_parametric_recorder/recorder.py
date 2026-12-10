# SPDX-License-Identifier: GPL-3.0-or-later
"""
Core Blender 5.3 Modeling Recorder Engine (Confirmed-Op-Only, Zero-Mesh-Bloat RAM Queue,
Plugin + Modifier Operation Capture, Undo-Proof Audit Log, and RAM-Flushing Save Sidecar Writer).

Architecture guarantees:
  1. NEVER saves or snapshots per-frame: strictly gated against modal drags (window.modal_operators)
     and animation playback; records ONLY when an operation is confirmed.
  2. NEVER writes to disk while modeling: stores compact symbolic operation records (~250 B each,
     zero raw vertex/face dumps) in RAM, writes to the .blend folder ONLY on Save (Ctrl+S), and
     releases flushed RAM buffers immediately after saving.
  3. Captures built-in operators, non-destructive & applied Modifiers, AND third-party plugin ops
     (HardOps, Boxcutter, BoolTool, LoopTools, MeshMachine, procedural generators, etc.).
"""

from __future__ import annotations

import datetime
import gc
import json
import math
import os
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

from .bmesh_tracker import (
    BLENDER_AVAILABLE,
    ensure_object_uid,
    get_edit_selection_counts,
    get_object_uid_readonly,
    matrix_world_to_affine,
    snapshot_curve_object,
    snapshot_edit_selection_compact,
    snapshot_mesh_object,
    snapshot_modifiers,
    snapshot_object_meta_light,
)
from .compiler import compile_session_to_solidarc
from .geometry_math import (
    AffineMap3D,
    Frame3D,
    Vec3,
    v3_dot,
    v3_len,
    v3_sub,
)
from .shape_recognizer import recognize_analytic_cad_shape

try:
    import bpy    # type: ignore[import-not-found]
    import bmesh  # type: ignore[import-not-found]
except ImportError:
    bmesh = None
    bpy = None

LEDGER_META_TEXT_NAME = ".solidarc_recorder_meta.json"


def _utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="milliseconds")


def _json_default(obj: Any) -> Any:
    """Serialize Frame3D, AffineMap3D, sets, and tuples cleanly into JSON dicts/lists."""
    if isinstance(obj, Frame3D):
        return {
            "origin": list(obj.origin),
            "x_axis": list(obj.x_axis),
            "y_axis": list(obj.y_axis),
            "z_axis": list(obj.z_axis),
        }
    if isinstance(obj, AffineMap3D):
        return {
            "col_x": list(obj.col_x),
            "col_y": list(obj.col_y),
            "col_z": list(obj.col_z),
            "shift": list(obj.shift),
        }
    if isinstance(obj, (set, tuple)):
        return list(obj)
    return str(obj)


def _atomic_write_text(target: Path, content: str) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{target.name}.", suffix=".tmp", dir=str(target.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(content)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(str(tmp_path), str(target))
    except Exception:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass
        raise


def _serialize_rna_value(val: Any) -> Any:
    """Safely convert Blender C-RNA property values (Vector, Euler, Matrix, bpy_prop_array) into JSON primitives."""
    if isinstance(val, (bool, int, float, str)) or val is None:
        return val
    # Note: Blender C-level <bpy id property array> implements sequence (__len__ + __getitem__)
    # without exposing a Python __iter__ attribute on hasattr()!
    if hasattr(val, "__len__") and hasattr(val, "__getitem__"):
        try:
            return [_serialize_rna_value(val[i]) for i in range(len(val))]
        except Exception:  # noqa: BLE001
            pass
    if hasattr(val, "__iter__"):
        try:
            return [_serialize_rna_value(item) for item in val]
        except Exception:  # noqa: BLE001
            pass
    return str(val)


def extract_operator_info(op: Any) -> Dict[str, Any]:
    """Extracts bl_idname, RNA properties, and nested macro sub-operators (e.g. MESH_OT_extrude_region_move)."""
    bl_idname = str(getattr(op, "bl_idname", ""))
    props: Dict[str, Any] = {}
    rna_props = getattr(getattr(op, "properties", None), "bl_rna", None)
    if rna_props is not None:
        for prop in rna_props.properties:
            ident = prop.identifier
            if ident == "rna_type":
                continue
            try:
                props[ident] = _serialize_rna_value(getattr(op.properties, ident))
            except Exception:  # noqa: BLE001
                pass

    macros: List[Dict[str, Any]] = []
    for sub in getattr(op, "macros", ()):
        macros.append(extract_operator_info(sub))

    return {
        "bl_idname": bl_idname,
        "label": str(getattr(op, "bl_label", bl_idname)),
        "properties": props,
        "macros": macros,
    }


def _find_macro_props(op_info: Dict[str, Any], prefix: str) -> Optional[Dict[str, Any]]:
    if op_info["bl_idname"].startswith(prefix):
        return op_info["properties"]
    for sub in op_info.get("macros", ()):
        if sub["bl_idname"].startswith(prefix):
            return sub["properties"]
    return None


def _is_modal_or_playing(wm: Any) -> bool:
    """
    Returns True if ANY interactive modal operator drag (Grab, Extrude, Bevel, Boxcutter, HardOps, etc.)
    or timeline animation playback is currently mid-flight.
    Guarantees ZERO per-frame recording — we record ONLY once an operation is confirmed!
    """
    if wm is None:
        return False
    for win in getattr(wm, "windows", ()):
        if len(getattr(win, "modal_operators", ())) > 0:
            return True
        scr = getattr(win, "screen", None)
        if scr is not None and getattr(scr, "is_animation_playing", False):
            return True
    return False


# ---------------------------------------------------------------------------
# Pure Navigation / Selection / UI Operators (Not Modeling Operations)
# Note: Any third-party modeling plugin operator (HOPS_OT_*, BC_OT_*, etc.) is NOT ignored!
# ---------------------------------------------------------------------------
IGNORED_OP_PREFIXES = (
    "VIEW3D_OT_select",
    "VIEW3D_OT_view",
    "VIEW3D_OT_navigate",
    "VIEW3D_OT_zoom",
    "VIEW3D_OT_move",
    "VIEW3D_OT_rotate",
    "VIEW3D_OT_cursor3d",
    "MESH_OT_select",
    "MESH_OT_loop_select",
    "MESH_OT_edgering_select",
    "MESH_OT_shortest_path_pick",
    "OBJECT_OT_select",
    "OBJECT_OT_editmode_toggle",
    "OBJECT_OT_mode_set",
    "OBJECT_OT_shade_",
    "WM_OT_",
    "SCREEN_OT_",
    "WORKSPACE_OT_",
    "OUTLINER_OT_select",
    "OUTLINER_OT_item_",
    "SOLIDARC_OT_",
    "ED_OT_undo",
    "ED_OT_redo",
)


class SolidArcSessionRecorder:
    """
    Confirmed-Op-Only, RAM-Light, Flush-on-Save Parametric CAD Session Recorder.
    """

    def __init__(self) -> None:
        self.recording_enabled: bool = True
        self.release_ram_on_save: bool = True
        self.write_python_builder: bool = True
        self.include_undone_in_cad: bool = False

        self.seq_counter: int = 0
        self.event_counter: int = 0

        # Compact symbolic operations currently queued in RAM since last Save (released on Ctrl+S!)
        self.events: List[Dict[str, Any]] = []
        self.raw_audit_log: List[Dict[str, Any]] = []

        # Undo/Redo tracking across both RAM and already-flushed disk operations (just tiny int IDs!)
        self.active_event_seqs: List[int] = []
        self.redo_event_seqs: List[int] = []
        self.undone_seq_set: Set[int] = set()
        self.redone_seq_set: Set[int] = set()

        # Count of operations already flushed to disk on previous Ctrl+S saves
        self.flushed_events_count: int = 0
        self.flushed_raw_count: int = 0
        self._bootstrapped_uids: Set[str] = set()

        # Lightweight O(1) object & modifier metadata (~180 B/object, ZERO vertex/face arrays!)
        self._last_op_count: int = 0
        self._last_op_signature: str = ""
        self._known_objects: Dict[str, Dict[str, Any]] = {}
        self._known_modifiers: Dict[str, List[Dict[str, Any]]] = {}
        self._pre_edit_cache: Dict[str, Dict[str, Any]] = {}
        self._last_edit_sel_sig: Dict[str, Tuple[int, int, int, int, int, int]] = {}
        self._internal_guard: bool = False

        # UI telemetry
        self.last_saved_solidarc_path: str = ""
        self.last_saved_log_path: str = ""
        self.last_save_status: str = "Ready — buffers in RAM, writes on Save (Ctrl+S)"
        self.last_validation_ok: bool = True
        self.last_facts: Dict[str, int] = {}
        self.recent_ui_summaries: List[str] = []

    def reset_session(self) -> None:
        self.seq_counter = 0
        self.event_counter = 0
        self.events.clear()
        self.raw_audit_log.clear()
        self.active_event_seqs.clear()
        self.redo_event_seqs.clear()
        self.undone_seq_set.clear()
        self.redone_seq_set.clear()
        self.flushed_events_count = 0
        self.flushed_raw_count = 0
        self._bootstrapped_uids.clear()
        self._last_op_count = 0
        self._last_op_signature = ""
        self._known_objects.clear()
        self._known_modifiers.clear()
        self._pre_edit_cache.clear()
        self._last_edit_sel_sig.clear()
        self.recent_ui_summaries.clear()

    # -----------------------------------------------------------------------
    # Lightweight .blend Metadata Stub & Disk History Merging
    # -----------------------------------------------------------------------

    def sync_to_blend_text_block(self) -> None:
        """
        Writes ONLY a tiny ~150-byte metadata pointer inside the .blend file (never bloats .blend!).
        Full history lives cleanly in <blend_stem>.solidarc.history.json next to the .blend file.
        """
        if not BLENDER_AVAILABLE or bpy is None:
            return
        meta = {
            "schema": "solidarc.blender.meta.v1",
            "seq_counter": self.seq_counter,
            "event_counter": self.event_counter,
            "flushed_events_count": self.flushed_events_count + len(self.events),
            "flushed_raw_count": self.flushed_raw_count + len(self.raw_audit_log),
            "bootstrapped_uids": sorted(self._bootstrapped_uids),
        }
        txt = bpy.data.texts.get(LEDGER_META_TEXT_NAME)
        if txt is None:
            txt = bpy.data.texts.new(LEDGER_META_TEXT_NAME)
        txt.clear()
        txt.write(json.dumps(meta))
        txt.use_fake_user = False

    def restore_from_blend_or_sidecar(self) -> bool:
        """Restores counters & UIDs from sidecar .solidarc.history.json (if saved) without hogging RAM."""
        if not BLENDER_AVAILABLE or bpy is None:
            return False
        restored = False
        txt = bpy.data.texts.get(LEDGER_META_TEXT_NAME)
        if txt is not None and txt.as_string().strip():
            try:
                meta = json.loads(txt.as_string())
                self.seq_counter = int(meta.get("seq_counter", 0))
                self.event_counter = int(meta.get("event_counter", 0))
                self.flushed_events_count = int(meta.get("flushed_events_count", 0))
                self.flushed_raw_count = int(meta.get("flushed_raw_count", 0))
                self._bootstrapped_uids = set(meta.get("bootstrapped_uids", []))
                restored = True
            except Exception:  # noqa: BLE001
                pass

        if bpy.data.filepath:
            abs_blend = Path(bpy.path.abspath(bpy.data.filepath)).resolve()
            hist_path = abs_blend.parent / f"{abs_blend.stem}.solidarc.history.json"
            if hist_path.is_file():
                try:
                    disk = json.loads(hist_path.read_text(encoding="utf-8"))
                    disk_evs = disk.get("events", [])
                    self.seq_counter = max(self.seq_counter, int(disk.get("seq_counter", 0)))
                    self.event_counter = max(self.event_counter, len(disk_evs))
                    self.flushed_events_count = len(disk_evs)
                    self.flushed_raw_count = len(disk.get("raw_audit_log", []))
                    for ev in disk_evs:
                        u = str(ev.get("object_uid", ""))
                        if u:
                            self._bootstrapped_uids.add(u)
                        if ev.get("active", True) and "seq" in ev:
                            self.active_event_seqs.append(int(ev["seq"]))
                    self.recent_ui_summaries = [
                        str(e.get("summary", f"{e.get('event_type')} {e.get('object_name')}"))
                        for e in disk_evs[-8:]
                    ]
                    restored = True
                except Exception:  # noqa: BLE001
                    pass
        return restored

    def to_json_dict(
        self,
        merged_events: Optional[List[Dict[str, Any]]] = None,
        merged_raw: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        evs = merged_events if merged_events is not None else self.events
        raw = merged_raw if merged_raw is not None else self.raw_audit_log
        return {
            "schema": "solidarc.blender.history.v1",
            "blender_version": (
                ".".join(str(x) for x in bpy.app.version) if BLENDER_AVAILABLE and bpy is not None else "standalone"
            ),
            "saved_at_utc": _utc_now_iso(),
            "seq_counter": self.seq_counter,
            "total_raw_actions": len(raw),
            "total_cad_events": len(evs),
            "active_cad_events": sum(1 for e in evs if e.get("active", True)),
            "events": evs,
            "raw_audit_log": raw,
        }

    # -----------------------------------------------------------------------
    # Scene Bootstrap (Compact Symbolic Shape Only — Zero Vertex Array Retention!)
    # -----------------------------------------------------------------------

    def bootstrap_current_scene(self, context: Any = None) -> None:
        if not BLENDER_AVAILABLE or bpy is None:
            return
        scene = getattr(context, "scene", None) or getattr(bpy.context, "scene", None)
        if scene is None:
            return

        for obj in scene.objects:
            if obj.type not in ("MESH", "CURVE"):
                continue
            uid = ensure_object_uid(obj)
            if obj.type == "MESH":
                light_meta = snapshot_object_meta_light(obj)
                mods = snapshot_modifiers(obj)
                self._known_objects[uid] = light_meta
                self._known_modifiers[uid] = mods
                if obj.mode == "EDIT":
                    self._pre_edit_cache[uid] = snapshot_edit_selection_compact(obj)
                    sel_c = get_edit_selection_counts(obj)
                    if sel_c is not None:
                        self._last_edit_sel_sig[uid] = sel_c

                if uid not in self._bootstrapped_uids and light_meta["vert_count"] > 0:
                    # Recognize parametric shape ONCE and immediately discard temporary mesh arrays!
                    tmp_full = snapshot_mesh_object(obj, include_selection=False)
                    shape = recognize_analytic_cad_shape(tmp_full["verts_world"], tmp_full["faces"])
                    del tmp_full
                    self._bootstrapped_uids.add(uid)
                    self._record_event(
                        event_type="BOOTSTRAP_OBJECT",
                        object_uid=uid,
                        object_name=obj.name,
                        op_idname="SCENE_BOOTSTRAP",
                        details={
                            "summary": f"BOOTSTRAP {obj.name}: {shape.get('kind', 'SOLID')}",
                            "shape": shape,
                            "matrix": light_meta["matrix"],
                        },
                    )
            elif obj.type == "CURVE":
                csnap = snapshot_curve_object(obj)
                self._known_objects[uid] = csnap
                self._known_modifiers[uid] = snapshot_modifiers(obj)
                if uid not in self._bootstrapped_uids and csnap["splines"]:
                    sp0 = csnap["splines"][0]
                    self._bootstrapped_uids.add(uid)
                    self._record_event(
                        event_type="CREATE_CURVE",
                        object_uid=uid,
                        object_name=obj.name,
                        op_idname="SCENE_BOOTSTRAP_CURVE",
                        details={
                            "summary": f"BOOTSTRAP_CURVE {obj.name}: pts={len(sp0['points'])} r={csnap['bevel_depth']:.4f}",
                            "points": sp0["points"],
                            "closed": sp0["closed"],
                            "bevel_depth": csnap["bevel_depth"],
                        },
                    )

        wm = getattr(bpy.context, "window_manager", None)
        if wm is not None:
            self._last_op_count = len(wm.operators)

    # -----------------------------------------------------------------------
    # Append-Only Symbolic Event Recording & F9 Redo Coalescing
    # -----------------------------------------------------------------------

    def _next_seq(self) -> int:
        self.seq_counter += 1
        return self.seq_counter

    def _append_raw_audit(self, action: str, payload: Dict[str, Any]) -> None:
        self.raw_audit_log.append({
            "seq": self._next_seq(),
            "timestamp_utc": _utc_now_iso(),
            "action": action,
            **payload,
        })

    def _record_event(
        self,
        event_type: str,
        object_uid: str,
        object_name: str,
        op_idname: str,
        details: Dict[str, Any],
        coalesce_last: bool = False,
    ) -> Dict[str, Any]:
        ts = _utc_now_iso()
        if coalesce_last and self.events:
            last = self.events[-1]
            if (
                last.get("active", True)
                and last.get("event_type") == event_type
                and last.get("object_uid") == object_uid
                and last.get("op_idname") == op_idname
            ):
                adj_hist = last.setdefault("adjustments", [])
                adj_hist.append({"timestamp_utc": ts, "updated": details})
                last.update(details)
                last["updated_at_utc"] = ts
                if self.recent_ui_summaries and "summary" in details:
                    self.recent_ui_summaries[-1] = str(details["summary"])
                self._append_raw_audit("ADJUST_LAST_OP", {
                    "event_type": event_type,
                    "object_uid": object_uid,
                    "object_name": object_name,
                    "op_idname": op_idname,
                    "summary": details.get("summary", ""),
                })
                return last

        self.redo_event_seqs.clear()
        self.event_counter += 1
        seq = self._next_seq()
        summary = str(details.get("summary") or f"{event_type} {object_name} ({op_idname})")

        ev: Dict[str, Any] = {
            "event_index": self.event_counter,
            "seq": seq,
            "timestamp_utc": ts,
            "active": True,
            "summary": summary,
            "event_type": event_type,
            "object_uid": object_uid,
            "object_name": object_name,
            "op_idname": op_idname,
            **details,
        }
        self.events.append(ev)
        if op_idname not in ("SCENE_BOOTSTRAP", "SCENE_BOOTSTRAP_CURVE"):
            self.active_event_seqs.append(seq)

        self.recent_ui_summaries.append(f"#{ev['event_index']} {summary}")
        if len(self.recent_ui_summaries) > 12:
            self.recent_ui_summaries = self.recent_ui_summaries[-12:]

        self._append_raw_audit("RECORD_CAD_OP", {
            "event_index": ev["event_index"],
            "event_seq": seq,
            "summary": summary,
            "event_type": event_type,
            "object_uid": object_uid,
            "object_name": object_name,
            "op_idname": op_idname,
        })
        return ev

    def insert_manual_marker(self, note: str) -> None:
        self._append_raw_audit("USER_MARKER", {"note": note})

    # -----------------------------------------------------------------------
    # Undo / Redo Handlers (Never Erases History — Works Across RAM & Flushed Disk!)
    # -----------------------------------------------------------------------

    def on_undo_post(self, scene: Any) -> None:
        self._append_raw_audit("BLENDER_UNDO", {"scene": getattr(scene, "name", "")})
        if self.active_event_seqs:
            target_seq = self.active_event_seqs.pop()
            self.redo_event_seqs.append(target_seq)
            self.undone_seq_set.add(target_seq)
            self.redone_seq_set.discard(target_seq)
            for ev in reversed(self.events):
                if ev.get("seq") == target_seq:
                    ev["active"] = False
                    ev["undone_at_utc"] = _utc_now_iso()
                    break
        self._refresh_known_scene_state_light(scene)

    def on_redo_post(self, scene: Any) -> None:
        self._append_raw_audit("BLENDER_REDO", {"scene": getattr(scene, "name", "")})
        if self.redo_event_seqs:
            target_seq = self.redo_event_seqs.pop()
            self.active_event_seqs.append(target_seq)
            self.undone_seq_set.discard(target_seq)
            self.redone_seq_set.add(target_seq)
            for ev in reversed(self.events):
                if ev.get("seq") == target_seq:
                    ev["active"] = True
                    ev["redone_at_utc"] = _utc_now_iso()
                    break
        self._refresh_known_scene_state_light(scene)

    def _refresh_known_scene_state_light(self, scene: Any) -> None:
        if scene is None:
            return
        cur_objs: Dict[str, Dict[str, Any]] = {}
        cur_mods: Dict[str, List[Dict[str, Any]]] = {}
        for obj in scene.objects:
            if obj.type == "MESH":
                uid = ensure_object_uid(obj)
                cur_objs[uid] = snapshot_object_meta_light(obj)
                cur_mods[uid] = snapshot_modifiers(obj)
                if obj.mode == "EDIT":
                    self._pre_edit_cache[uid] = snapshot_edit_selection_compact(obj)
                    sc = get_edit_selection_counts(obj)
                    if sc is not None:
                        self._last_edit_sel_sig[uid] = sc
            elif obj.type == "CURVE":
                uid = ensure_object_uid(obj)
                cur_objs[uid] = snapshot_curve_object(obj)
                cur_mods[uid] = snapshot_modifiers(obj)
        self._known_objects = cur_objs
        self._known_modifiers = cur_mods
        if BLENDER_AVAILABLE and bpy is not None and getattr(bpy.context, "window_manager", None):
            self._last_op_count = len(bpy.context.window_manager.operators)

    # -----------------------------------------------------------------------
    # Confirmed-Operation-Only Depsgraph Handler (ZERO Per-Frame Work!)
    # -----------------------------------------------------------------------

    def on_depsgraph_update(self, context: Any = None) -> None:
        if not self.recording_enabled or self._internal_guard or not BLENDER_AVAILABLE or bpy is None:
            return
        ctx = context or bpy.context
        wm = getattr(ctx, "window_manager", None)

        # STRICT CONFIRMED-OP GATE: Do ZERO work while any interactive modal drag or playback is active!
        if _is_modal_or_playing(wm):
            return

        self._internal_guard = True
        try:
            scene = getattr(ctx, "scene", None)
            if scene is None or wm is None:
                return

            ops = wm.operators
            op_count = len(ops)
            latest_op = ops[-1] if op_count > 0 else None

            op_info: Optional[Dict[str, Any]] = None
            is_f9_adjust = False

            if latest_op is not None:
                info = extract_operator_info(latest_op)
                sig = json.dumps(info, sort_keys=True, default=str)
                if op_count > self._last_op_count:
                    op_info = info
                    self._last_op_count = op_count
                    self._last_op_signature = sig
                elif op_count == self._last_op_count and sig != self._last_op_signature and op_count > 0:
                    op_info = info
                    is_f9_adjust = True
                    self._last_op_signature = sig
            else:
                self._last_op_count = 0
                self._last_op_signature = ""

            handled_explicit_op = False
            if op_info is not None:
                idname = op_info["bl_idname"]
                if idname in ("OBJECT_OT_editmode_toggle", "OBJECT_OT_mode_set"):
                    # Entering Edit Mode: cache initial Edit selection immediately!
                    act = getattr(ctx, "active_object", None)
                    if act is not None and act.type == "MESH" and getattr(act, "mode", "OBJECT") == "EDIT":
                        u = ensure_object_uid(act)
                        self._pre_edit_cache[u] = snapshot_edit_selection_compact(act)
                        sc = get_edit_selection_counts(act)
                        if sc is not None:
                            self._last_edit_sel_sig[u] = sc
                elif not any(idname.startswith(pref) for pref in IGNORED_OP_PREFIXES):
                    handled_explicit_op = self._handle_confirmed_operator(ctx, scene, op_info, is_f9_adjust)

            # Event-driven Edit Mode selection cache update (ONLY when selection counts actually changed!)
            edit_obj = getattr(ctx, "edit_object", None)
            if edit_obj is not None and edit_obj.type == "MESH" and not handled_explicit_op:
                e_uid = ensure_object_uid(edit_obj)
                sc = get_edit_selection_counts(edit_obj)
                if sc is not None and sc != self._last_edit_sel_sig.get(e_uid):
                    self._pre_edit_cache[e_uid] = snapshot_edit_selection_compact(edit_obj)
                    self._last_edit_sel_sig[e_uid] = sc

            # Lightweight O(1) reconciliation for Modifiers, Plugin side-effects, Silent Transforms & New/Deleted Objects
            self._reconcile_confirmed_scene_diffs(ctx, scene, op_info, handled_explicit_op)

        finally:
            self._internal_guard = False

    # -----------------------------------------------------------------------
    # Confirmed Operator Dispatcher (Built-In + Third-Party Plugins!)
    # -----------------------------------------------------------------------

    def _handle_confirmed_operator(
        self,
        ctx: Any,
        scene: Any,
        op_info: Dict[str, Any],
        is_f9_adjust: bool,
    ) -> bool:
        idname = op_info["bl_idname"]
        props = op_info["properties"]
        active_obj = getattr(ctx, "active_object", None) or getattr(ctx, "object", None)
        uid = ensure_object_uid(active_obj) if active_obj is not None else ""
        obj_name = active_obj.name if active_obj is not None else "Object"
        in_edit = (active_obj is not None and getattr(active_obj, "mode", "OBJECT") == "EDIT")

        self._append_raw_audit("CONFIRMED_OPERATOR", {
            "bl_idname": idname,
            "object_uid": uid,
            "object_name": obj_name,
            "mode": "EDIT" if in_edit else "OBJECT",
            "is_f9_adjust": is_f9_adjust,
            "properties": props,
            "macros": op_info.get("macros", []),
        })

        # 1. Primitive Mesh / Interactive Add
        if idname.startswith("MESH_OT_primitive_") or idname == "VIEW3D_OT_interactive_add":
            if active_obj is not None and active_obj.type == "MESH":
                tmp_snap = snapshot_mesh_object(active_obj, include_selection=in_edit)
                shape = self._classify_primitive_op(idname, props, tmp_snap, in_edit)
                loc = tmp_snap["matrix"]["shift"]
                self._bootstrapped_uids.add(uid)
                self._record_event(
                    event_type="CREATE_PRIMITIVE",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": f"CREATE {obj_name}: {shape.get('kind')} at ({loc[0]:.3f}, {loc[1]:.3f}, {loc[2]:.3f})",
                        "in_edit_mode": in_edit,
                        "shape": shape,
                        "matrix": tmp_snap["matrix"],
                    },
                    coalesce_last=is_f9_adjust,
                )
                del tmp_snap
                self._known_objects[uid] = snapshot_object_meta_light(active_obj)
                self._known_modifiers[uid] = snapshot_modifiers(active_obj)
                if in_edit:
                    self._pre_edit_cache[uid] = snapshot_edit_selection_compact(active_obj)
                    sc = get_edit_selection_counts(active_obj)
                    if sc is not None:
                        self._last_edit_sel_sig[uid] = sc
                return True

        # 2. Curve Primitive Add
        if idname.startswith("CURVE_OT_primitive_"):
            if active_obj is not None and active_obj.type == "CURVE":
                csnap = snapshot_curve_object(active_obj)
                self._bootstrapped_uids.add(uid)
                if csnap["splines"]:
                    sp0 = csnap["splines"][0]
                    self._record_event(
                        event_type="CREATE_CURVE",
                        object_uid=uid,
                        object_name=obj_name,
                        op_idname=idname,
                        details={
                            "summary": f"CREATE_CURVE {obj_name}: pts={len(sp0['points'])} r={csnap['bevel_depth']:.4f}",
                            "points": sp0["points"],
                            "closed": sp0["closed"],
                            "bevel_depth": csnap["bevel_depth"],
                        },
                        coalesce_last=is_f9_adjust,
                    )
                self._known_objects[uid] = csnap
                return True

        # 3. Edit Mode Modeling Operations
        if in_edit and active_obj is not None and active_obj.type == "MESH":
            pre_snap = self._pre_edit_cache.get(uid)
            post_sel = snapshot_edit_selection_compact(active_obj)
            recorded_edit = True

            # 3A. EXTRUDE
            if "extrude" in idname.lower():
                delta_world, signed_dist = self._extract_extrude_displacement(op_info, pre_snap, post_sel)
                regions = pre_snap.get("selected_regions", []) if pre_snap else []
                sel_faces = pre_snap.get("selected_faces", []) if pre_snap else []
                self._record_event(
                    event_type="EDIT_EXTRUDE",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": f"EXTRUDE {obj_name}: dist={signed_dist:+.4f} delta=({delta_world[0]:.3f}, {delta_world[1]:.3f}, {delta_world[2]:.3f})",
                        "distance": signed_dist,
                        "delta_world": delta_world,
                        "selected_regions": regions if not is_f9_adjust else self.events[-1].get("selected_regions", regions),
                        "selected_faces": sel_faces if not is_f9_adjust else self.events[-1].get("selected_faces", sel_faces),
                    },
                    coalesce_last=is_f9_adjust,
                )

            # 3B. BEVEL / CHAMFER / FILLET (MESH_OT_bevel or Plugin Bevel in Edit Mode)
            elif idname == "MESH_OT_bevel" or ("bevel" in idname.lower() or "chamfer" in idname.lower() or "fillet" in idname.lower()):
                aff = matrix_world_to_affine(active_obj)
                avg_scale = (v3_len(aff.col_x) + v3_len(aff.col_y) + v3_len(aff.col_z)) / 3.0
                raw_w = props.get("offset", props.get("width", props.get("radius", 0.02)))
                offset_val = float(raw_w) * max(avg_scale, 1.0e-6)
                segments = int(props.get("segments", 1 if "chamfer" in idname.lower() else 1))
                profile = float(props.get("profile", 0.5))
                clamp = bool(props.get("clamp_overlap", True))
                sel_edges = (
                    pre_snap.get("selected_edges", []) if (pre_snap and not is_f9_adjust)
                    else (self.events[-1].get("selected_edges", []) if (is_f9_adjust and self.events) else [])
                )
                cad_blend = "Chamfer" if (segments <= 1 or profile <= 0.15) else "Fillet"
                e0_str = ""
                if sel_edges:
                    p0 = sel_edges[0]["position"]
                    e0_str = f" edge0=({p0[0]:.3f},{p0[1]:.3f},{p0[2]:.3f})"
                self._record_event(
                    event_type="EDIT_BEVEL",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": (
                            f"BEVEL {obj_name}: edges={len(sel_edges)}{e0_str} "
                            f"size={offset_val:.4f} segments={segments} -> SolidArc {cad_blend}"
                        ),
                        "offset": offset_val,
                        "segments": segments,
                        "profile": profile,
                        "clamp_overlap": clamp,
                        "affect": str(props.get("affect", "EDGES")),
                        "selected_edges": sel_edges,
                    },
                    coalesce_last=is_f9_adjust,
                )

            # 3C. INSET FACES
            elif idname == "MESH_OT_inset":
                aff = matrix_world_to_affine(active_obj)
                avg_scale = (v3_len(aff.col_x) + v3_len(aff.col_y) + v3_len(aff.col_z)) / 3.0
                thickness = float(props.get("thickness", 0.02)) * max(avg_scale, 1.0e-6)
                depth = float(props.get("depth", 0.0)) * max(avg_scale, 1.0e-6)
                sel_faces = (
                    pre_snap.get("selected_faces", []) if (pre_snap and not is_f9_adjust)
                    else (self.events[-1].get("selected_faces", []) if (is_f9_adjust and self.events) else [])
                )
                self._record_event(
                    event_type="EDIT_INSET",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": f"INSET {obj_name}: faces={len(sel_faces)} width={thickness:.4f} depth={depth:.4f}",
                        "thickness": thickness,
                        "depth": depth,
                        "selected_faces": sel_faces,
                    },
                    coalesce_last=is_f9_adjust,
                )

            # 3D. SHRINK/FATTEN / PUSH-PULL
            elif idname in ("TRANSFORM_OT_shrink_fatten", "TRANSFORM_OT_push_pull"):
                offset_val = float(props.get("value", 0.01))
                sel_faces = pre_snap.get("selected_faces", []) if pre_snap else []
                total_f = int(pre_snap.get("face_count", 0)) if pre_snap else 0
                self._record_event(
                    event_type="EDIT_OFFSET_FACES",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": f"OFFSET_FACES {obj_name}: offset={offset_val:+.4f} faces={len(sel_faces)}",
                        "offset": offset_val,
                        "all_faces_selected": (total_f > 0 and len(sel_faces) >= total_f),
                        "selected_faces": sel_faces if not is_f9_adjust else self.events[-1].get("selected_faces", sel_faces),
                    },
                    coalesce_last=is_f9_adjust,
                )

            # 3E. SOLIDIFY IN EDIT MODE
            elif idname == "MESH_OT_solidify":
                thickness = float(props.get("thickness", 0.02))
                sel_faces = pre_snap.get("selected_faces", []) if pre_snap else []
                self._record_event(
                    event_type="EDIT_SOLIDIFY",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": f"SOLIDIFY {obj_name}: thickness={thickness:.4f}",
                        "thickness": thickness,
                        "selected_faces": sel_faces,
                    },
                    coalesce_last=is_f9_adjust,
                )

            # 3F. SPIN / SCREW
            elif idname in ("MESH_OT_spin", "MESH_OT_screw"):
                angle = float(props.get("angle", 2.0 * math.pi))
                center = props.get("center", [0.0, 0.0, 0.0])
                axis = props.get("axis", [0.0, 0.0, 1.0])
                prof_pts = [v["position"] for v in (pre_snap.get("selected_verts", []) if pre_snap else [])]
                self._record_event(
                    event_type="EDIT_SPIN",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": f"REVOLVE {obj_name}: angle={math.degrees(angle):.1f}deg",
                        "angle": angle,
                        "center": center,
                        "axis": axis,
                        "profile_points_3d": prof_pts if not is_f9_adjust else self.events[-1].get("profile_points_3d", prof_pts),
                    },
                    coalesce_last=is_f9_adjust,
                )

            # 3G. BRIDGE EDGE LOOPS
            elif idname == "MESH_OT_bridge_edge_loops":
                loops_3d = self._extract_selected_loops_3d(pre_snap)
                self._record_event(
                    event_type="EDIT_BRIDGE_LOFT",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": f"BRIDGE_LOFT {obj_name}: sections={len(loops_3d)}",
                        "loops_3d": loops_3d,
                    },
                    coalesce_last=is_f9_adjust,
                )

            # 3H. BISECT PLANE CUT
            elif idname == "MESH_OT_bisect":
                bmin = pre_snap.get("bbox_min", (0.0, 0.0, 0.0)) if pre_snap else (0.0, 0.0, 0.0)
                bmax = pre_snap.get("bbox_max", (1.0, 1.0, 1.0)) if pre_snap else (1.0, 1.0, 1.0)
                span = v3_len(v3_sub(bmax, bmin))
                self._record_event(
                    event_type="EDIT_BISECT",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": f"BISECT {obj_name}",
                        "plane_co": props.get("plane_co", [0.0, 0.0, 0.0]),
                        "plane_no": props.get("plane_no", [0.0, 0.0, 1.0]),
                        "clear_inner": bool(props.get("clear_inner", False)),
                        "clear_outer": bool(props.get("clear_outer", False)),
                        "body_span": max(span, 1.0),
                    },
                    coalesce_last=is_f9_adjust,
                )

            # 3I. DELETE / DISSOLVE
            elif idname == "MESH_OT_delete":
                del_type = str(props.get("type", "VERT"))
                if del_type in ("FACE", "ONLY_FACE"):
                    self._record_event(
                        event_type="EDIT_DELETE_FACES",
                        object_uid=uid,
                        object_name=obj_name,
                        op_idname=idname,
                        details={
                            "summary": f"DELETE_FACES {obj_name}",
                            "selected_faces": pre_snap.get("selected_faces", []) if pre_snap else [],
                        },
                    )
            elif idname.startswith("MESH_OT_dissolve_"):
                self._record_event(
                    event_type="EDIT_DISSOLVE",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": f"DISSOLVE {obj_name}",
                        "selected_edges": pre_snap.get("selected_edges", []) if pre_snap else [],
                    },
                )

            # 3J. DIRECT G / R / S EDIT TRANSFORM ON FACES, EDGES, OR VERTICES
            elif idname in ("TRANSFORM_OT_translate", "TRANSFORM_OT_resize", "TRANSFORM_OT_rotate"):
                sel_faces = pre_snap.get("selected_faces", []) if pre_snap else []
                sel_edges = pre_snap.get("selected_edges", []) if pre_snap else []
                sel_verts = pre_snap.get("selected_verts", []) if pre_snap else []
                if idname == "TRANSFORM_OT_translate":
                    val = props.get("value", [0.0, 0.0, 0.0])
                    vec = (float(val[0]), float(val[1]), float(val[2]))
                    pl = AffineMap3D.translation(vec)
                    self._record_event(
                        event_type="EDIT_TRANSFORM",
                        object_uid=uid,
                        object_name=obj_name,
                        op_idname=idname,
                        details={
                            "summary": f"EDIT_TRANSLATE {obj_name}: delta=({vec[0]:.3f}, {vec[1]:.3f}, {vec[2]:.3f})",
                            "transform_kind": "TRANSLATE",
                            "vector": vec,
                            "placement": {"col_x": pl.col_x, "col_y": pl.col_y, "col_z": pl.col_z, "shift": pl.shift},
                            "selected_faces": sel_faces if not is_f9_adjust else self.events[-1].get("selected_faces", sel_faces),
                            "selected_edges": sel_edges if not is_f9_adjust else self.events[-1].get("selected_edges", sel_edges),
                            "selected_verts": sel_verts if not is_f9_adjust else self.events[-1].get("selected_verts", sel_verts),
                        },
                        coalesce_last=is_f9_adjust,
                    )
                elif idname == "TRANSFORM_OT_resize":
                    val = props.get("value", [1.0, 1.0, 1.0])
                    factor = (float(val[0]) + float(val[1]) + float(val[2])) / 3.0
                    self._record_event(
                        event_type="EDIT_TRANSFORM",
                        object_uid=uid,
                        object_name=obj_name,
                        op_idname=idname,
                        details={
                            "summary": f"EDIT_SCALE {obj_name}: factor={factor:.4f}",
                            "transform_kind": "SCALE",
                            "factor": factor,
                            "selected_faces": sel_faces if not is_f9_adjust else self.events[-1].get("selected_faces", sel_faces),
                        },
                        coalesce_last=is_f9_adjust,
                    )
                elif idname == "TRANSFORM_OT_rotate":
                    ang = float(props.get("orient_axis_angle", props.get("value", 0.0)))
                    axis = props.get("axis", [0.0, 0.0, 1.0])
                    self._record_event(
                        event_type="EDIT_TRANSFORM",
                        object_uid=uid,
                        object_name=obj_name,
                        op_idname=idname,
                        details={
                            "summary": f"EDIT_ROTATE {obj_name}: angle={math.degrees(ang):.2f}deg",
                            "transform_kind": "ROTATE",
                            "angle": ang,
                            "axis": axis,
                            "selected_faces": sel_faces if not is_f9_adjust else self.events[-1].get("selected_faces", sel_faces),
                        },
                        coalesce_last=is_f9_adjust,
                    )
            else:
                # 3K. Third-Party Edit-Mode Plugin Operator (LoopTools, MeshMachine, Machin3Tools, etc.)
                tmp_full = snapshot_mesh_object(active_obj, include_selection=False)
                shape = recognize_analytic_cad_shape(tmp_full["verts_world"], tmp_full["faces"])
                del tmp_full
                self._record_event(
                    event_type="PLUGIN_MESH_OP",
                    object_uid=uid,
                    object_name=obj_name,
                    op_idname=idname,
                    details={
                        "summary": f"PLUGIN_EDIT {idname} on {obj_name}",
                        "plugin_properties": props,
                        "shape": shape,
                    },
                    coalesce_last=is_f9_adjust,
                )

            self._known_objects[uid] = snapshot_object_meta_light(active_obj)
            self._pre_edit_cache[uid] = post_sel
            sc = get_edit_selection_counts(active_obj)
            if sc is not None:
                self._last_edit_sel_sig[uid] = sc
            return recorded_edit

        # 4. Object Mode Built-In & Plugin Operations
        if not in_edit and active_obj is not None:
            # 4A. Explicit Modifier Apply / Convert to Mesh
            if idname in ("OBJECT_OT_modifier_apply", "OBJECT_OT_convert", "OBJECT_OT_visual_geometry_to_mesh"):
                mod_name = str(props.get("modifier", ""))
                prev_mods = self._known_modifiers.get(uid, [])
                cur_mods = snapshot_modifiers(active_obj)
                cur_names = {m.get("name") for m in cur_mods}
                applied_list = (
                    [m for m in prev_mods if m.get("name") == mod_name]
                    if mod_name
                    else [m for m in prev_mods if m.get("name") not in cur_names]
                )
                for applied_mod in applied_list:
                    self._record_event(
                        event_type="APPLY_MODIFIER",
                        object_uid=uid,
                        object_name=obj_name,
                        op_idname=idname,
                        details={
                            "summary": f"MODIFIER_APPLY {obj_name}: {applied_mod.get('type')}({applied_mod.get('name')})",
                            "modifier": applied_mod,
                        },
                    )
                self._known_modifiers[uid] = cur_mods
                self._known_objects[uid] = snapshot_object_meta_light(active_obj)
                return True

            # 4B. Object Transform (Move / Rotate / Scale)
            if idname in ("TRANSFORM_OT_translate", "TRANSFORM_OT_rotate", "TRANSFORM_OT_resize"):
                any_rec = False
                for sel_obj in getattr(ctx, "selected_objects", [active_obj]):
                    if sel_obj.type not in ("MESH", "CURVE"):
                        continue
                    s_uid = ensure_object_uid(sel_obj)
                    old_meta = self._known_objects.get(s_uid)
                    new_aff = matrix_world_to_affine(sel_obj)
                    if old_meta and "matrix" in old_meta:
                        old_m = old_meta["matrix"]
                        old_aff = AffineMap3D(
                            col_x=tuple(old_m["col_x"]),
                            col_y=tuple(old_m["col_y"]),
                            col_z=tuple(old_m["col_z"]),
                            shift=tuple(old_m["shift"]),
                        )
                        delta_aff = new_aff.compose(old_aff.invert())
                        if not delta_aff.is_identity():
                            sh = delta_aff.shift
                            self._record_event(
                                event_type="OBJECT_TRANSFORM",
                                object_uid=s_uid,
                                object_name=sel_obj.name,
                                op_idname=idname,
                                details={
                                    "summary": (
                                        f"TRANSFORM {sel_obj.name} ({idname.replace('TRANSFORM_OT_', '').upper()}): "
                                        f"delta=({sh[0]:.3f}, {sh[1]:.3f}, {sh[2]:.3f})"
                                    ),
                                    "delta_placement": {
                                        "col_x": delta_aff.col_x,
                                        "col_y": delta_aff.col_y,
                                        "col_z": delta_aff.col_z,
                                        "shift": delta_aff.shift,
                                    },
                                    "new_matrix": {
                                        "col_x": new_aff.col_x,
                                        "col_y": new_aff.col_y,
                                        "col_z": new_aff.col_z,
                                        "shift": new_aff.shift,
                                    },
                                },
                                coalesce_last=is_f9_adjust,
                            )
                            any_rec = True
                    self._known_objects[s_uid] = snapshot_object_meta_light(sel_obj)
                return any_rec

            # 4C. Duplicate Object (Shift+D / Alt+D)
            if idname.startswith("OBJECT_OT_duplicate"):
                trans_props = _find_macro_props(op_info, "TRANSFORM_OT_translate")
                vec = trans_props.get("value", [0.0, 0.0, 0.0]) if trans_props else [0.0, 0.0, 0.0]
                shift = (float(vec[0]), float(vec[1]), float(vec[2]))
                for sel_obj in getattr(ctx, "selected_objects", [active_obj]):
                    if sel_obj.type != "MESH":
                        continue
                    old_tag = str(sel_obj.get("_solidarc_uid", ""))
                    new_uid = f"obj_{getattr(sel_obj, 'session_uid', sel_obj.name)}"
                    sel_obj["_solidarc_uid"] = new_uid
                    self._bootstrapped_uids.add(new_uid)
                    src_uid = old_tag if old_tag in self._known_objects and old_tag != new_uid else next(iter(self._known_objects.keys()), "")
                    pl = AffineMap3D.translation(shift)
                    self._record_event(
                        event_type="OBJECT_DUPLICATE",
                        object_uid=new_uid,
                        object_name=sel_obj.name,
                        op_idname=idname,
                        details={
                            "summary": f"DUPLICATE {sel_obj.name} from {src_uid}: shift=({shift[0]:.3f}, {shift[1]:.3f}, {shift[2]:.3f})",
                            "source_uid": src_uid,
                            "delta_placement": {
                                "col_x": pl.col_x, "col_y": pl.col_y, "col_z": pl.col_z, "shift": pl.shift,
                            },
                        },
                        coalesce_last=is_f9_adjust,
                    )
                    self._known_objects[new_uid] = snapshot_object_meta_light(sel_obj)
                    self._known_modifiers[new_uid] = snapshot_modifiers(sel_obj)
                return True

        return False

    # -----------------------------------------------------------------------
    # O(1) Scene, Modifier & Third-Party Plugin Reconciliation
    # -----------------------------------------------------------------------

    def _reconcile_confirmed_scene_diffs(
        self,
        ctx: Any,
        scene: Any,
        op_info: Optional[Dict[str, Any]],
        handled_explicit_op: bool,
    ) -> None:
        """
        Lightweight O(1)-per-object diff catching:
          - Modifier additions, parameter edits, removals, AND plugin smart-apply (BoolTool / HardOps / Boxcutter!)
          - Plugin-spawned objects (BoltFactory, GearGen, Archimesh, Boxcutter cutters, Script meshes)
          - Silent property-panel / script transforms
          - Object Join & Delete
        """
        idname = op_info["bl_idname"] if op_info else ""
        op_lower = idname.lower()
        present_uids: Set[str] = set()

        for obj in scene.objects:
            if obj.type not in ("MESH", "CURVE"):
                continue
            uid = ensure_object_uid(obj)
            present_uids.add(uid)

            # A. Brand-new object spawned by Plugin / Add-on / Paste / Script
            if uid not in self._known_objects:
                if obj.type == "MESH":
                    light_meta = snapshot_object_meta_light(obj)
                    mods = snapshot_modifiers(obj)
                    self._known_objects[uid] = light_meta
                    self._known_modifiers[uid] = mods
                    if uid not in self._bootstrapped_uids and light_meta["vert_count"] > 0:
                        tmp_full = snapshot_mesh_object(obj, include_selection=False)
                        shape = recognize_analytic_cad_shape(tmp_full["verts_world"], tmp_full["faces"])
                        del tmp_full
                        self._bootstrapped_uids.add(uid)
                        self._record_event(
                            event_type="CREATE_PRIMITIVE",
                            object_uid=uid,
                            object_name=obj.name,
                            op_idname=idname or "PLUGIN_OR_SCRIPT_CREATE",
                            details={
                                "summary": f"CREATE {obj.name}: {shape.get('kind')} via {idname or 'SCENE'}",
                                "in_edit_mode": False,
                                "shape": shape,
                                "matrix": light_meta["matrix"],
                            },
                        )
                    for m in mods:
                        self._record_event(
                            event_type="MODIFIER_ADD",
                            object_uid=uid,
                            object_name=obj.name,
                            op_idname=idname or "MODIFIER_NEW",
                            details={
                                "summary": f"MODIFIER_ADD {obj.name}: {m.get('type')}({m.get('name')})",
                                "modifier": m,
                            },
                        )
                elif obj.type == "CURVE":
                    csnap = snapshot_curve_object(obj)
                    self._known_objects[uid] = csnap
                    self._known_modifiers[uid] = snapshot_modifiers(obj)
                    if uid not in self._bootstrapped_uids and csnap["splines"]:
                        sp0 = csnap["splines"][0]
                        self._bootstrapped_uids.add(uid)
                        self._record_event(
                            event_type="CREATE_CURVE",
                            object_uid=uid,
                            object_name=obj.name,
                            op_idname=idname or "CURVE_CREATE",
                            details={
                                "summary": f"CREATE_CURVE {obj.name}: pts={len(sp0['points'])}",
                                "points": sp0["points"],
                                "closed": sp0["closed"],
                                "bevel_depth": csnap["bevel_depth"],
                            },
                        )
                continue

            # B. Existing Object: Check Modifier Stack Diffs & Silent Plugin Operations!
            old_meta = self._known_objects[uid]
            new_meta = snapshot_object_meta_light(obj) if obj.type == "MESH" else snapshot_curve_object(obj)
            cur_mods = snapshot_modifiers(obj)
            prev_mods = self._known_modifiers.get(uid, [])

            topo_changed = (
                obj.type == "MESH"
                and getattr(obj, "mode", "OBJECT") == "OBJECT"
                and (
                    new_meta["vert_count"] != old_meta.get("vert_count")
                    or new_meta["edge_count"] != old_meta.get("edge_count")
                    or new_meta["face_count"] != old_meta.get("face_count")
                )
            )

            if cur_mods != prev_mods:
                prev_by_name = {m["name"]: m for m in prev_mods}
                cur_by_name = {m["name"]: m for m in cur_mods}

                # Added modifiers
                for mname, mdata in cur_by_name.items():
                    if mname not in prev_by_name:
                        self._record_event(
                            event_type="MODIFIER_ADD",
                            object_uid=uid,
                            object_name=obj.name,
                            op_idname=idname or "OBJECT_OT_modifier_add",
                            details={
                                "summary": f"MODIFIER_ADD {obj.name}: {mdata.get('type')}({mname})",
                                "modifier": mdata,
                            },
                        )
                    elif mdata != prev_by_name[mname]:
                        self._record_event(
                            event_type="MODIFIER_UPDATE",
                            object_uid=uid,
                            object_name=obj.name,
                            op_idname=idname or "MODIFIER_PROPERTY_EDIT",
                            details={
                                "summary": f"MODIFIER_UPDATE {obj.name}: {mdata.get('type')}({mname})",
                                "modifier": mdata,
                            },
                            coalesce_last=True,
                        )

                # Removed modifiers: If topology changed simultaneously -> Plugin applied the modifier!
                for mname, old_m in prev_by_name.items():
                    if mname not in cur_by_name:
                        if topo_changed and not handled_explicit_op:
                            self._record_event(
                                event_type="APPLY_MODIFIER",
                                object_uid=uid,
                                object_name=obj.name,
                                op_idname=idname or "PLUGIN_MODIFIER_APPLY",
                                details={
                                    "summary": f"MODIFIER_APPLY {obj.name}: {old_m.get('type')}({mname}) via {idname or 'Plugin'}",
                                    "modifier": old_m,
                                },
                            )
                            handled_explicit_op = True
                        else:
                            self._record_event(
                                event_type="MODIFIER_REMOVE",
                                object_uid=uid,
                                object_name=obj.name,
                                op_idname=idname or "OBJECT_OT_modifier_remove",
                                details={
                                    "summary": f"MODIFIER_REMOVE {obj.name}: {old_m.get('type')}({mname})",
                                    "modifier": old_m,
                                },
                            )
                self._known_modifiers[uid] = cur_mods

            # C. Silent Transform Change (e.g. N-panel Location/Rotation/Scale fields or Python/Plugin transform!)
            if obj.type == "MESH" and not handled_explicit_op and "matrix" in old_meta and "matrix" in new_meta:
                old_m = old_meta["matrix"]
                new_m = new_meta["matrix"]
                old_aff = AffineMap3D(tuple(old_m["col_x"]), tuple(old_m["col_y"]), tuple(old_m["col_z"]), tuple(old_m["shift"]))
                new_aff = AffineMap3D(tuple(new_m["col_x"]), tuple(new_m["col_y"]), tuple(new_m["col_z"]), tuple(new_m["shift"]))
                delta_aff = new_aff.compose(old_aff.invert())
                if not delta_aff.is_identity():
                    sh = delta_aff.shift
                    self._record_event(
                        event_type="OBJECT_TRANSFORM",
                        object_uid=uid,
                        object_name=obj.name,
                        op_idname=idname or "PROPERTY_TRANSFORM",
                        details={
                            "summary": f"TRANSFORM {obj.name}: delta=({sh[0]:.3f}, {sh[1]:.3f}, {sh[2]:.3f})",
                            "delta_placement": {
                                "col_x": delta_aff.col_x, "col_y": delta_aff.col_y, "col_z": delta_aff.col_z, "shift": delta_aff.shift,
                            },
                            "new_matrix": new_m,
                        },
                    )

            self._known_objects[uid] = new_meta

        # D. Vanished Objects: Detect Plugin Destructive Boolean (BoolTool Auto / Boxcutter) vs Join vs Delete!
        vanished = [u for u in list(self._known_objects.keys()) if u not in present_uids]
        if vanished:
            active_obj = getattr(ctx, "active_object", None)
            is_bool_plugin = any(k in op_lower for k in ("bool", "cutter", "slice", "difference", "union", "intersect", "carve"))
            if idname == "OBJECT_OT_join" and active_obj is not None:
                host_uid = ensure_object_uid(active_obj)
                self._record_event(
                    event_type="OBJECT_JOIN",
                    object_uid=host_uid,
                    object_name=active_obj.name,
                    op_idname=idname,
                    details={
                        "summary": f"JOIN {active_obj.name} <- {vanished}",
                        "joined_uids": vanished,
                    },
                )
            elif is_bool_plugin and active_obj is not None:
                host_uid = ensure_object_uid(active_obj)
                bool_op = "UNION" if "union" in op_lower else ("INTERSECT" if "intersect" in op_lower else "DIFFERENCE")
                recent_applied_cutters = {
                    str(ev.get("modifier", {}).get("tool_uid", ""))
                    for ev in self.events[-4:]
                    if ev.get("event_type") == "APPLY_MODIFIER"
                }
                for v_uid in vanished:
                    if v_uid in recent_applied_cutters:
                        continue
                    self._record_event(
                        event_type="PLUGIN_BOOLEAN",
                        object_uid=host_uid,
                        object_name=active_obj.name,
                        op_idname=idname,
                        details={
                            "summary": f"PLUGIN_BOOLEAN {active_obj.name} ({bool_op}) cutter={self._known_objects[v_uid].get('name', v_uid)}",
                            "operation": bool_op,
                            "cutter_uid": v_uid,
                        },
                    )
            else:
                for v_uid in vanished:
                    old_name = self._known_objects[v_uid].get("name", v_uid)
                    self._record_event(
                        event_type="OBJECT_DELETE",
                        object_uid=v_uid,
                        object_name=str(old_name),
                        op_idname=idname or "OBJECT_REMOVED",
                        details={"summary": f"DELETE {old_name}"},
                    )
            for v_uid in vanished:
                self._known_objects.pop(v_uid, None)
                self._known_modifiers.pop(v_uid, None)
                self._pre_edit_cache.pop(v_uid, None)
                self._last_edit_sel_sig.pop(v_uid, None)

    # -----------------------------------------------------------------------
    # Operator Geometry Helpers
    # -----------------------------------------------------------------------

    def _classify_primitive_op(
        self,
        idname: str,
        props: Dict[str, Any],
        post_snap: Dict[str, Any],
        in_edit: bool,
    ) -> Dict[str, Any]:
        loc = tuple(float(x) for x in props.get("location", post_snap.get("centroid", (0.0, 0.0, 0.0))))
        if not in_edit and post_snap.get("verts_world"):
            recognized = recognize_analytic_cad_shape(post_snap["verts_world"], post_snap["faces"])
            if idname == "MESH_OT_primitive_cylinder_add":
                verts_n = int(props.get("vertices", 32))
                if verts_n < 14 and recognized.get("kind") != "PRISM":
                    r = float(props.get("radius", 1.0))
                    d = float(props.get("depth", 2.0))
                    return {
                        "kind": "PRISM",
                        "frame": Frame3D(origin=(loc[0], loc[1], loc[2] - 0.5 * d)),
                        "radius": r,
                        "sides": verts_n,
                        "height": d,
                    }
            return recognized

        if idname == "MESH_OT_primitive_cube_add":
            sz = float(props.get("size", 2.0))
            sc = props.get("scale", [1.0, 1.0, 1.0])
            w, d, h = sz * float(sc[0]), sz * float(sc[1]), sz * float(sc[2])
            return {
                "kind": "BOX",
                "frame": Frame3D(origin=(loc[0], loc[1], loc[2] - 0.5 * h)),
                "width": w,
                "depth": d,
                "height": h,
            }
        if idname == "MESH_OT_primitive_cylinder_add":
            r = float(props.get("radius", 1.0))
            h = float(props.get("depth", 2.0))
            vn = int(props.get("vertices", 32))
            fr = Frame3D(origin=(loc[0], loc[1], loc[2] - 0.5 * h))
            if vn >= 14:
                return {"kind": "CYLINDER", "frame": fr, "radius": r, "height": h}
            return {"kind": "PRISM", "frame": fr, "radius": r, "sides": vn, "height": h}
        if idname in ("MESH_OT_primitive_uv_sphere_add", "MESH_OT_primitive_ico_sphere_add"):
            r = float(props.get("radius", 1.0))
            return {"kind": "SPHERE", "center": loc, "radius": r}
        if idname == "MESH_OT_primitive_cone_add":
            r1 = float(props.get("radius1", 1.0))
            r2 = float(props.get("radius2", 0.0))
            h = float(props.get("depth", 2.0))
            return {
                "kind": "CONE",
                "frame": Frame3D(origin=(loc[0], loc[1], loc[2] - 0.5 * h)),
                "radius1": r1,
                "radius2": r2,
                "height": h,
            }
        if idname == "MESH_OT_primitive_torus_add":
            return {
                "kind": "TORUS",
                "center": loc,
                "axis": (0.0, 0.0, 1.0),
                "major_radius": float(props.get("major_radius", 1.0)),
                "minor_radius": float(props.get("minor_radius", 0.25)),
            }
        return recognize_analytic_cad_shape(post_snap.get("verts_world", []), post_snap.get("faces", []))

    def _extract_extrude_displacement(
        self,
        op_info: Dict[str, Any],
        pre_snap: Optional[Dict[str, Any]],
        post_snap: Dict[str, Any],
    ) -> Tuple[Vec3, float]:
        ref_normal: Vec3 = (0.0, 0.0, 1.0)
        if pre_snap:
            regs = pre_snap.get("selected_regions", [])
            sfaces = pre_snap.get("selected_faces", [])
            if regs:
                ref_normal = tuple(regs[0]["normal"])  # type: ignore[assignment]
            elif sfaces:
                ref_normal = tuple(sfaces[0]["normal"])  # type: ignore[assignment]

        sf_props = _find_macro_props(op_info, "TRANSFORM_OT_shrink_fatten")
        if sf_props and "value" in sf_props:
            d = float(sf_props["value"])
            return ((ref_normal[0] * d, ref_normal[1] * d, ref_normal[2] * d), d)

        actual_vec = self._measure_new_verts_displacement(pre_snap, post_snap)
        if actual_vec is not None and v3_len(actual_vec) > 1.0e-5:
            return (actual_vec, v3_dot(actual_vec, ref_normal))

        tr_props = _find_macro_props(op_info, "TRANSFORM_OT_translate")
        if tr_props and "value" in tr_props:
            val = tr_props["value"]
            vec = (float(val[0]), float(val[1]), float(val[2]))
            return (vec, v3_dot(vec, ref_normal))

        return ((0.0, 0.0, 0.0), 0.0)

    @staticmethod
    def _measure_new_verts_displacement(
        pre_snap: Optional[Dict[str, Any]],
        post_snap: Dict[str, Any],
    ) -> Optional[Vec3]:
        if not pre_snap:
            return None
        sel_v = pre_snap.get("selected_verts", [])
        post_sel_v = post_snap.get("selected_verts", [])
        if not sel_v or not post_sel_v:
            return None
        c_before = (
            sum(v["position"][0] for v in sel_v) / len(sel_v),
            sum(v["position"][1] for v in sel_v) / len(sel_v),
            sum(v["position"][2] for v in sel_v) / len(sel_v),
        )
        c_after = (
            sum(v["position"][0] for v in post_sel_v) / len(post_sel_v),
            sum(v["position"][1] for v in post_sel_v) / len(post_sel_v),
            sum(v["position"][2] for v in post_sel_v) / len(post_sel_v),
        )
        return v3_sub(c_after, c_before)

    @staticmethod
    def _extract_selected_loops_3d(pre_snap: Optional[Dict[str, Any]]) -> List[List[Vec3]]:
        if not pre_snap:
            return []
        segs = [e["endpoints"] for e in pre_snap.get("selected_edges", []) if "endpoints" in e]
        if not segs:
            return []
        quant = 1.0e-5

        def qk(p: Vec3) -> Tuple[int, int, int]:
            return (round(p[0] / quant), round(p[1] / quant), round(p[2] / quant))

        adj: Dict[Tuple[int, int, int], List[Tuple[int, Vec3]]] = {}
        for idx, (a, b) in enumerate(segs):
            adj.setdefault(qk(a), []).append((idx, b))
            adj.setdefault(qk(b), []).append((idx, a))

        used: Set[int] = set()
        loops: List[List[Vec3]] = []
        for idx, (a, b) in enumerate(segs):
            if idx in used:
                continue
            used.add(idx)
            chain = [a, b]
            cur = b
            while True:
                nbs = [(ei, pt) for ei, pt in adj.get(qk(cur), ()) if ei not in used]
                if not nbs:
                    break
                ei, nxt = nbs[0]
                used.add(ei)
                if qk(nxt) == qk(a):
                    break
                chain.append(nxt)
                cur = nxt
            if len(chain) >= 3:
                loops.append(chain)
        return loops

    # -----------------------------------------------------------------------
    # Save Sidecar Files in the EXACT Same Folder as .blend & Release RAM!
    # -----------------------------------------------------------------------

    def export_next_to_blend(self, blend_filepath: Optional[str] = None) -> Tuple[bool, str]:
        """
        Called ONLY when saving the .blend file (Ctrl+S -> save_post) or manual Export Now:
          1) Loads any earlier flushed events from <blend_folder>/<blend_stem>.solidarc.history.json
          2) Appends the compact operations accumulated in RAM since the last save
          3) Compiles & writes <blend_stem>.solidarc (+ .history.json + .solidarc.py) in the .blend folder
          4) Releases RAM buffers (events.clear(), raw_audit_log.clear(), _pre_edit_cache.clear(), gc.collect())!
        """
        raw_path = blend_filepath
        if not raw_path and BLENDER_AVAILABLE and bpy is not None:
            raw_path = bpy.data.filepath
        if not raw_path:
            msg = "Save your .blend file first (Ctrl+S) so SolidArc saves into the same folder."
            self.last_save_status = msg
            return (False, msg)

        if BLENDER_AVAILABLE and bpy is not None:
            abs_blend = Path(bpy.path.abspath(raw_path)).resolve()
            scene = getattr(bpy.context, "scene", None)
            if scene is not None:
                self._refresh_known_scene_state_light(scene)
        else:
            abs_blend = Path(raw_path).resolve()

        folder = abs_blend.parent
        stem = abs_blend.stem or "Untitled"

        solidarc_path = folder / f"{stem}.solidarc"
        history_path = folder / f"{stem}.solidarc.history.json"
        py_path = folder / f"{stem}.solidarc.py"

        # Merge previously flushed disk history (if saving again in an ongoing session) + current RAM queue!
        disk_events: List[Dict[str, Any]] = []
        disk_raw: List[Dict[str, Any]] = []
        if history_path.is_file():
            try:
                prev_doc = json.loads(history_path.read_text(encoding="utf-8"))
                disk_events = list(prev_doc.get("events", []))
                disk_raw = list(prev_doc.get("raw_audit_log", []))
            except Exception:  # noqa: BLE001
                disk_events = []
                disk_raw = []

        # Apply any Undo/Redo state changes that happened in RAM against earlier flushed events
        seen_seqs: Set[int] = set()
        merged_events: List[Dict[str, Any]] = []
        for ev in disk_events:
            sq = int(ev.get("seq", -1))
            if sq in self.undone_seq_set:
                ev["active"] = False
            elif sq in self.redone_seq_set:
                ev["active"] = True
            seen_seqs.add(sq)
            merged_events.append(ev)

        for ev in self.events:
            sq = int(ev.get("seq", -1))
            if sq not in seen_seqs:
                seen_seqs.add(sq)
                merged_events.append(ev)

        seen_raw_seqs = {int(r.get("seq", -1)) for r in disk_raw}
        merged_raw = list(disk_raw)
        for r in self.raw_audit_log:
            if int(r.get("seq", -1)) not in seen_raw_seqs:
                merged_raw.append(r)

        toml_text, py_text, diag = compile_session_to_solidarc(
            title=stem,
            events=merged_events,
            scene_objects=self._known_objects,
            scene_modifiers=self._known_modifiers,
            include_undone_events=self.include_undone_in_cad,
        )

        save_audit = {
            "seq": self._next_seq(),
            "timestamp_utc": _utc_now_iso(),
            "action": "SAVE_SOLIDARC_AND_RELEASE_RAM",
            "blend_file": str(abs_blend),
            "solidarc_file": str(solidarc_path),
            "flushed_ram_ops": len(self.events),
            "total_ops": len(merged_events),
            "valid": diag["valid"],
            "facts": diag["facts"],
        }
        merged_raw.append(save_audit)

        _atomic_write_text(solidarc_path, toml_text)
        _atomic_write_text(
            history_path,
            json.dumps(self.to_json_dict(merged_events, merged_raw), indent=2, default=_json_default),
        )
        if self.write_python_builder:
            _atomic_write_text(py_path, py_text)

        # RELEASE RAM BUFFERS AFTER FLUSHING TO DISK!
        ram_released_count = len(self.events)
        self.flushed_events_count = len(merged_events)
        self.flushed_raw_count = len(merged_raw)
        if self.release_ram_on_save:
            self.events.clear()
            self.raw_audit_log.clear()
            self._pre_edit_cache.clear()
            self.undone_seq_set.clear()
            self.redone_seq_set.clear()
            gc.collect()

        self.last_saved_solidarc_path = str(solidarc_path)
        self.last_saved_log_path = str(history_path)
        self.last_validation_ok = bool(diag["valid"])
        self.last_facts = diag["facts"]
        self.last_save_status = (
            f"Saved {solidarc_path.name} ({diag['facts'].get('steps', 0)} CAD steps, "
            f"flushed & released {ram_released_count} RAM ops)"
        )
        return (True, self.last_save_status)


# Global Singleton Instance
RECORDER = SolidArcSessionRecorder()
