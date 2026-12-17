#!/usr/bin/env python3
"""Render studio beauty previews of every car type (Cycles CPU).

    python tools/render_previews.py                # all types
    python tools/render_previews.py --types locomotive --samples 64
"""
from __future__ import annotations

import argparse
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

from train_gen.ao import bake_weather            # noqa: E402
from train_gen.cars import CAR_TYPES, CarOpts, build_car  # noqa: E402
from train_gen.render import beauty_shot         # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--types", nargs="+", default=list(CAR_TYPES),
                    choices=list(CAR_TYPES))
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--out", default=os.path.join(REPO, "docs"))
    args = ap.parse_args()

    for ctype in args.types:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        t0 = time.time()
        r = build_car(ctype, seed=args.seed,
                      opts=CarOpts(broken_windows=0.25))
        bpy.context.view_layer.update()
        bake_weather(r["objects"], grime=0.55, samples=6, seed=1)
        out = os.path.join(args.out, f"preview_{ctype}.png")
        beauty_shot(out, r["objects"], size=(1100, 700),
                    samples=args.samples)
        print(f"{ctype}: {out} ({time.time() - t0:.0f}s)")


if __name__ == "__main__":
    main()
