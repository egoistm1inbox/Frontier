#!/usr/bin/env python3
"""Generate the procedural train fleet as game-ready GLB files.

Examples:
    python tools/generate_fleet.py                       # everything, 2 variants
    python tools/generate_fleet.py --types boxcar tankcar --variants 4
    python tools/generate_fleet.py --no-lod --seed-base 900

Output: assets/trains/<type>_v<seed>.glb (+ _lod1/_lod2) + manifest.json
Run with the project venv:  .venv/bin/python tools/generate_fleet.py
"""
from __future__ import annotations

import argparse
import json
import zlib
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

from train_gen.ao import bake_weather            # noqa: E402
from train_gen.cars import CAR_TYPES, CarOpts, build_car  # noqa: E402
from train_gen.export import delete_objects, export_glb, make_lod  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def tri_count(roots) -> int:
    from train_gen.export import collect_hierarchy
    n = 0
    for r in roots:
        for o in collect_hierarchy(r):
            if o.type == 'MESH':
                n += len(o.data.polygons)
    return n


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--types", nargs="+", default=list(CAR_TYPES),
                    choices=list(CAR_TYPES))
    ap.add_argument("--variants", type=int, default=2)
    ap.add_argument("--seed-base", type=int, default=100)
    ap.add_argument("--out", default=os.path.join(REPO, "assets", "trains"))
    ap.add_argument("--no-lod", action="store_true")
    ap.add_argument("--broken", type=float, default=0.25,
                    help="probability of broken windows per car")
    args = ap.parse_args()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    manifest = {
        "generator": "tools/generate_fleet.py",
        "conventions": {
            "units": "metres",
            "railhead_z": 0.0,
            "forward": "+Y (Blender) / -Z (glTF yup)",
            "origin": "rail level, centre of car",
            "nodes": {
                "car_root": "root empty; extras carry metadata",
                "body": "single multi-material mesh (paint/steel/glass/...)",
                "truck_F/R": "bogie pivot empties (yaw them to steer)",
                "truck_F/R_frame": "bogie sideframe mesh",
                "truck_F/R_axle1/2": "wheelset meshes, origin at axle centre "
                                     "(rotate local X to roll)",
                "coupler_F/R": "coupler snap empties (align F of car A with "
                               "R of car B to couple)",
            },
            "vertex_colors": "COLOR_0 = baked AO + biome weathering, "
                             "multiplied into flat base colours",
        },
        "assets": [],
    }

    t0 = time.time()
    for ctype in args.types:
        for v in range(args.variants):
            seed = args.seed_base + v * 97 + zlib.crc32(ctype.encode()) % 50
            seed = abs(seed) % 100000
            opts = CarOpts(broken_windows=args.broken)
            r = build_car(ctype, seed=seed, opts=opts)
            bpy.context.view_layer.update()
            bake_weather(r["objects"], tint=(0.62, 0.60, 0.57), grime=0.45,
                         dust=0.18, samples=6, seed=seed)

            base = f"{ctype}_v{seed}"
            path0 = os.path.join(args.out, base + ".glb")
            export_glb(path0, [r["root"]],
                       meta={"asset": base, **r["meta"]})
            entry = dict(r["meta"])
            entry.update({"file": base + ".glb", "tris": tri_count([r["root"]]),
                          "lods": []})

            if not args.no_lod:
                for tag, ratio in (("_lod1", 0.35), ("_lod2", 0.12)):
                    lods = make_lod([r["root"]], ratio, tag)
                    p = os.path.join(args.out, base + tag + ".glb")
                    export_glb(p, lods, meta={"asset": base + tag,
                                              "lod_ratio": ratio,
                                              **r["meta"]})
                    entry["lods"].append(base + tag + ".glb")
                    entry["tris_" + tag[1:]] = tri_count(lods)
                    delete_objects(lods)
            delete_objects([r["root"]])
            manifest["assets"].append(entry)
            print(f"  {base}: {entry['tris']} tris"
                  + (f" (+lods {entry.get('tris_lod1')}/"
                     f"{entry.get('tris_lod2')})" if not args.no_lod else ""))

    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, "manifest.json"), "w") as fh:
        json.dump(manifest, fh, indent=2)
    print(f"fleet complete: {len(manifest['assets'])} GLBs in "
          f"{time.time() - t0:.0f}s -> {args.out}")


if __name__ == "__main__":
    main()
