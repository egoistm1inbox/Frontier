#!/usr/bin/env python3
"""Build the three apocalypse biome scenes (city / desert / forest) as GLBs.

Each scene: procedural ground + track + train consist (some cars derailed)
+ scatter props, weathered per biome.

Examples:
    python tools/scatter_scenes.py                     # all three scenes
    python tools/scatter_scenes.py --scenes desert --seed 7
    python tools/scatter_scenes.py --no-render         # skip preview PNGs

Output: assets/scenes/<biome>.glb + manifest.json + docs/preview_scene_<biome>.png
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

from train_gen.export import delete_objects, export_glb  # noqa: E402
from train_gen.render import beauty_shot          # noqa: E402
from train_gen.scenes import SCENES               # noqa: E402
from train_gen import track as T                  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# per-scene beauty-shot framing + world tint
SHOT = {
    "city":   dict(yaw_deg=62, pitch_deg=17, lens=46, frame_pad=1.30,
                   world=(0.20, 0.21, 0.23), sun_energy=4.5),
    "desert": dict(yaw_deg=132, pitch_deg=13, lens=48, frame_pad=1.28,
                   world=(0.30, 0.27, 0.22), sun_energy=4.6),
    "forest": dict(yaw_deg=34, pitch_deg=10, lens=46, frame_pad=1.30,
                   world=(0.17, 0.19, 0.16), sun_energy=3.6),
}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--scenes", nargs="+", default=list(SCENES),
                    choices=list(SCENES))
    ap.add_argument("--seed", type=int, default=3)
    ap.add_argument("--out", default=os.path.join(REPO, "assets", "scenes"))
    ap.add_argument("--no-render", action="store_true")
    ap.add_argument("--samples", type=int, default=44)
    args = ap.parse_args()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    manifest = {
        "generator": "tools/scatter_scenes.py",
        "conventions": {
            "units": "metres", "railhead_z": 0.0,
            "forward": "+Y per car (car_root nodes keep full hierarchy)",
            "note": "each train is a car_root hierarchy inside the scene "
                    "GLB — instance or animate them independently",
        },
        "scenes": [],
    }

    t0 = time.time()
    for name in args.scenes:
        t1 = time.time()
        sc = SCENES[name](seed=args.seed)
        bpy.context.view_layer.update()
        base = f"{name}"
        path = os.path.join(args.out, base + ".glb")
        export_glb(path, sc["roots"],
                   meta={"asset": base, **sc["meta"]})
        entry = dict(sc["meta"])
        entry["file"] = base + ".glb"
        entry["path"] = T.path_to_dict(sc["path"])
        entry["cars"] = [
            {"type": c["meta"]["car_type"], "seed": c["meta"]["seed"],
             "snap": c["meta"]["coupler_snap_m"]} for c in sc["cars"]]
        manifest["scenes"].append(entry)
        print(f"  {base}: {len(sc['cars'])} cars, track "
              f"{entry['path']['length_m']} m -> {path}")

        if not args.no_render:
            shot = dict(SHOT[name])
            yaw = shot.pop("yaw_deg"); pitch = shot.pop("pitch_deg")
            lens = shot.pop("lens"); pad = shot.pop("frame_pad")
            # frame on the consist (not the whole track/ground)
            car_objs = [o for c in sc["cars"] for o in c["objects"]]
            out_png = os.path.join(REPO, "docs", f"preview_scene_{name}.png")
            beauty_shot(out_png, car_objs, size=(1280, 720),
                        samples=args.samples, yaw_deg=yaw, pitch_deg=pitch,
                        lens=lens, frame_pad=pad, ground=False, **shot)
            entry["preview"] = f"docs/preview_scene_{name}.png"
            print(f"      preview -> {entry['preview']}")
        delete_objects(sc["roots"])   # isolate the next scene
        print(f"      done in {time.time() - t1:.0f}s")

    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, "manifest.json"), "w") as fh:
        json.dump(manifest, fh, indent=2)
    print(f"scenes complete: {len(manifest['scenes'])} GLBs in "
          f"{time.time() - t0:.0f}s -> {args.out}")


if __name__ == "__main__":
    main()
