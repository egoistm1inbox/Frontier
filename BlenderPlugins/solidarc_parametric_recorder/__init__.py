# SPDX-License-Identifier: GPL-3.0-or-later
"""
SolidArc Parametric CAD Recorder — Blender 5.3 Extension / Add-on.

Confirmed-operation-only recorder (zero per-frame overhead, zero disk writes while modeling,
stores compact symbolic operations + plugin/modifier actions in RAM, and flushes/releases RAM
into <blend_stem>.solidarc in the exact same folder when you save your .blend file).
"""

from __future__ import annotations

bl_info = {
    "name": "SolidArc Parametric CAD Recorder",
    "author": "Frontier / SolidArc",
    "version": (1, 0, 0),
    "blender": (5, 3, 0),
    "location": "View3D > Sidebar (N) > SolidArc CAD | Automatic on File > Save (Ctrl+S)",
    "description": (
        "Records confirmed modeling, modifier, and plugin operations in RAM and saves a native "
        "parametric .solidarc CAD feature tree in the same folder as your .blend file on Save."
    ),
    "category": "Modeling",
}

from pathlib import Path
from typing import Any, Optional

from .recorder import RECORDER

try:
    import bpy  # type: ignore[import-not-found]
    from bpy.app.handlers import persistent  # type: ignore[import-not-found]
    from bpy.props import BoolProperty, StringProperty  # type: ignore[import-not-found]
    from bpy.types import AddonPreferences, Operator, Panel  # type: ignore[import-not-found]

    _HAS_BPY = True
except ImportError:
    bpy = None
    _HAS_BPY = False


if _HAS_BPY:

    # -----------------------------------------------------------------------
    # Persistent Application Handlers (Zero Background Polling Timers!)
    # -----------------------------------------------------------------------

    @persistent
    def _on_load_post(*_args: Any) -> None:
        RECORDER.reset_session()
        restored = RECORDER.restore_from_blend_or_sidecar()
        RECORDER.bootstrap_current_scene()
        if restored:
            RECORDER.last_save_status = (
                f"Restored {RECORDER.flushed_events_count} saved CAD ops — new ops buffered in RAM"
            )
        else:
            RECORDER.last_save_status = "Recording confirmed ops in RAM — Ctrl+S writes .solidarc"

    @persistent
    def _on_depsgraph_update_post(scene: Any, *_args: Any) -> None:
        RECORDER.on_depsgraph_update()

    @persistent
    def _on_undo_post(scene: Any, *_args: Any) -> None:
        RECORDER.on_undo_post(scene)

    @persistent
    def _on_redo_post(scene: Any, *_args: Any) -> None:
        RECORDER.on_redo_post(scene)

    @persistent
    def _on_save_pre(*_args: Any) -> None:
        RECORDER.sync_to_blend_text_block()

    @persistent
    def _on_save_post(*args: Any) -> None:
        # Saves <blend_stem>.solidarc + .history.json in the EXACT folder of the .blend file & releases RAM!
        fpath: Optional[str] = None
        if args and isinstance(args[0], str) and args[0]:
            fpath = args[0]
        elif bpy.data.filepath:
            fpath = bpy.data.filepath
        RECORDER.export_next_to_blend(fpath)

    # -----------------------------------------------------------------------
    # Operators
    # -----------------------------------------------------------------------

    class SOLIDARC_OT_export_now(Operator):
        bl_idname = "solidarc.export_now"
        bl_label = "Save .solidarc Next to .blend Now"
        bl_description = "Flush recorded RAM operations to <blend_name>.solidarc in the .blend folder and release RAM"

        def execute(self, context: Any) -> set[str]:
            RECORDER.sync_to_blend_text_block()
            ok, msg = RECORDER.export_next_to_blend(bpy.data.filepath)
            if ok:
                self.report({"INFO"}, msg)
                return {"FINISHED"}
            self.report({"WARNING"}, msg)
            return {"CANCELLED"}

    class SOLIDARC_OT_toggle_recording(Operator):
        bl_idname = "solidarc.toggle_recording"
        bl_label = "Pause / Resume Recording"
        bl_description = "Pause or resume confirmed-operation SolidArc CAD recording"

        def execute(self, context: Any) -> set[str]:
            RECORDER.recording_enabled = not RECORDER.recording_enabled
            state = "RESUMED" if RECORDER.recording_enabled else "PAUSED"
            self.report({"INFO"}, f"SolidArc CAD Recorder {state}")
            return {"FINISHED"}

    class SOLIDARC_OT_rescan_scene(Operator):
        bl_idname = "solidarc.rescan_scene"
        bl_label = "Scan Pre-Existing Meshes"
        bl_description = "Ensure all current scene meshes and modifiers are registered in the SolidArc ledger"

        def execute(self, context: Any) -> set[str]:
            RECORDER.bootstrap_current_scene(context)
            self.report({"INFO"}, f"Scene scanned ({len(RECORDER._known_objects)} objects tracked)")
            return {"FINISHED"}

    class SOLIDARC_OT_insert_marker(Operator):
        bl_idname = "solidarc.insert_marker"
        bl_label = "Add History Checkpoint Note"
        bl_description = "Insert a named note in the append-only .solidarc.history.json audit log"

        note: StringProperty(name="Checkpoint Note", default="Ready for SolidArc fillets/booleans")  # type: ignore[valid-type]

        def invoke(self, context: Any, event: Any) -> set[str]:
            return context.window_manager.invoke_props_dialog(self)

        def execute(self, context: Any) -> set[str]:
            RECORDER.insert_manual_marker(self.note)
            self.report({"INFO"}, f"Recorded checkpoint: {self.note}")
            return {"FINISHED"}

    class SOLIDARC_OT_open_output_folder(Operator):
        bl_idname = "solidarc.open_output_folder"
        bl_label = "Open .blend / .solidarc Folder"
        bl_description = "Open the folder where the .blend and .solidarc files are saved"

        def execute(self, context: Any) -> set[str]:
            if not bpy.data.filepath:
                self.report({"WARNING"}, "Save the .blend file first.")
                return {"CANCELLED"}
            folder = str(Path(bpy.path.abspath(bpy.data.filepath)).resolve().parent)
            bpy.ops.wm.path_open(filepath=folder)
            return {"FINISHED"}

    # -----------------------------------------------------------------------
    # Add-on Preferences & 3D Viewport N-Panel UI
    # -----------------------------------------------------------------------

    class SOLIDARC_AddonPreferences(AddonPreferences):
        bl_idname = __package__ or "solidarc_parametric_recorder"

        write_py_builder: BoolProperty(  # type: ignore[valid-type]
            name="Also Write Python Builder (<name>.solidarc.py)",
            default=True,
            description="Save a standalone Python CAD generator alongside <name>.solidarc",
            update=lambda self, _ctx: setattr(RECORDER, "write_python_builder", bool(self.write_py_builder)),
        )

        include_undone: BoolProperty(  # type: ignore[valid-type]
            name="Include Undone Steps in Compiled .solidarc",
            default=False,
            description=(
                "Note: .solidarc.history.json ALWAYS records 100% of actions including undone ones. "
                "Enable this only if you also want undone steps replayed inside the compiled .solidarc geometry"
            ),
            update=lambda self, _ctx: setattr(RECORDER, "include_undone_in_cad", bool(self.include_undone)),
        )

        def draw(self, context: Any) -> None:
            layout = self.layout
            layout.label(text="SolidArc Parametric CAD Recorder (Blender 5.3)", icon="MOD_BOOLEAN")
            layout.prop(self, "write_py_builder")
            layout.prop(self, "include_undone")

    class VIEW3D_PT_solidarc_recorder(Panel):
        bl_space_type = "VIEW_3D"
        bl_region_type = "UI"
        bl_category = "SolidArc CAD"
        bl_label = "SolidArc CAD Recorder"

        def draw(self, context: Any) -> None:
            layout = self.layout

            box_top = layout.box()
            row = box_top.row(align=True)
            if RECORDER.recording_enabled:
                row.label(text="CONFIRMED-OP RECORDING (RAM)", icon="REC")
                row.operator("solidarc.toggle_recording", text="Pause", icon="PAUSE")
            else:
                row.label(text="PAUSED", icon="PAUSE")
                row.operator("solidarc.toggle_recording", text="Resume", icon="PLAY")

            col_stats = box_top.column(align=True)
            col_stats.label(text=f"Queued in RAM (unflushed): {len(RECORDER.events)} ops")
            col_stats.label(text=f"Saved on Disk: {RECORDER.flushed_events_count} ops")

            box_dest = layout.box()
            if bpy.data.filepath:
                blend_p = Path(bpy.path.abspath(bpy.data.filepath)).resolve()
                box_dest.label(text=f"Folder: {blend_p.parent}", icon="FILE_FOLDER")
                box_dest.label(text=f"Output: {blend_p.stem}.solidarc", icon="FILE_3D")
            else:
                box_dest.label(text="Unsaved .blend — press Ctrl+S to flush RAM -> .solidarc", icon="INFO")

            if RECORDER.last_save_status:
                icon = "CHECKMARK" if RECORDER.last_validation_ok else "ERROR"
                box_dest.label(text=RECORDER.last_save_status, icon=icon)

            col_btn = layout.column(align=True)
            col_btn.scale_y = 1.25
            col_btn.operator("solidarc.export_now", icon="EXPORT")

            row_sub = layout.row(align=True)
            row_sub.operator("solidarc.rescan_scene", text="Sync Scene", icon="FILE_REFRESH")
            row_sub.operator("solidarc.insert_marker", text="Add Note", icon="BOOKMARKS")
            if bpy.data.filepath:
                row_sub.operator("solidarc.open_output_folder", text="", icon="FOLDER_REDIRECT")

            box_feed = layout.box()
            box_feed.label(text="Recent Confirmed Operations:", icon="TIME")
            if not RECORDER.recent_ui_summaries:
                box_feed.label(text="Model as usual — ops store in RAM & flush on Ctrl+S")
            else:
                for line in reversed(RECORDER.recent_ui_summaries[-8:]):
                    box_feed.label(text=line)

    _CLASSES = (
        SOLIDARC_OT_export_now,
        SOLIDARC_OT_toggle_recording,
        SOLIDARC_OT_rescan_scene,
        SOLIDARC_OT_insert_marker,
        SOLIDARC_OT_open_output_folder,
        SOLIDARC_AddonPreferences,
        VIEW3D_PT_solidarc_recorder,
    )

    def _initial_one_shot_bootstrap() -> Optional[float]:
        try:
            RECORDER.restore_from_blend_or_sidecar()
            RECORDER.bootstrap_current_scene()
        except Exception:  # noqa: BLE001
            pass
        return None  # Returns None -> runs ONCE on enable, ZERO repeating polling!

    def register() -> None:
        for cls in _CLASSES:
            bpy.utils.register_class(cls)

        for handler_list, fn in (
            (bpy.app.handlers.load_post, _on_load_post),
            (bpy.app.handlers.depsgraph_update_post, _on_depsgraph_update_post),
            (bpy.app.handlers.undo_post, _on_undo_post),
            (bpy.app.handlers.redo_post, _on_redo_post),
            (bpy.app.handlers.save_pre, _on_save_pre),
            (bpy.app.handlers.save_post, _on_save_post),
        ):
            if fn not in handler_list:
                handler_list.append(fn)

        bpy.app.timers.register(_initial_one_shot_bootstrap, first_interval=0.1, persistent=False)

    def unregister() -> None:
        for handler_list, fn in (
            (bpy.app.handlers.load_post, _on_load_post),
            (bpy.app.handlers.depsgraph_update_post, _on_depsgraph_update_post),
            (bpy.app.handlers.undo_post, _on_undo_post),
            (bpy.app.handlers.redo_post, _on_redo_post),
            (bpy.app.handlers.save_pre, _on_save_pre),
            (bpy.app.handlers.save_post, _on_save_post),
        ):
            if fn in handler_list:
                handler_list.remove(fn)

        for cls in reversed(_CLASSES):
            bpy.utils.unregister_class(cls)
