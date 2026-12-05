#!/usr/bin/env python3
"""Encode the native rolling-window exit controls at labelled 3x slow playback; requires Pillow."""

from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import shutil

from PIL import Image


def Main() -> None:
    Parser = argparse.ArgumentParser(description=__doc__)
    Parser.add_argument("--source", type=pathlib.Path, default=pathlib.Path("Build/WindowExitSequence"))
    Parser.add_argument("--output", type=pathlib.Path,
                        default=pathlib.Path("Exhibits/Images/VehicleTyreFluid/WindowExit"))
    Arguments = Parser.parse_args()
    Arguments.output.mkdir(parents=True, exist_ok=True)
    Origin = {
        "Description": "Two optical edge envelopes over exactly the same native GPU state at every sample.",
        "Simulation": "Fixed world-space puff, sixteen-metre horizontal rolling window moving at twelve metres per second.",
        "Grid": [96, 16, 96],
        "CellSizeMeters": 1.0 / 6.0,
        "NativeSamplesPerMode": 25,
        "SimulatedSeconds": 0.8,
        "Playback": "3x slow motion, then 0.6 seconds held blank before the loop restarts. No synthetic intermediate pictures.",
        "GifDurationMilliseconds": 3000,
        "Processing": "GIF palette quantization only; no painted smoke or optical interpolation.",
        "ReadbackSha256": {},
        "OutputSha256": {},
    }
    for Mode, Name in enumerate(("NarrowBand", "SmoothExit")):
        Pictures = []
        for Tick in range(25):
            Source = Arguments.source / f"Mode{Mode}-{Tick}.png"
            with Image.open(Source) as Picture:
                if Picture.size != (321, 181):
                    raise ValueError(f"Unexpected native image dimensions: {Source}")
                Pictures.append(Picture.convert("RGB"))
            Origin["ReadbackSha256"][Source.name] = hashlib.sha256(Source.read_bytes()).hexdigest()
        ColorLookupSheet = Image.new("RGB", (321, 181 * len(Pictures)))
        for Index, Picture in enumerate(Pictures):
            ColorLookupSheet.paste(Picture, (0, 181 * Index))
        ColorLookup = ColorLookupSheet.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
        Encoded = [Picture.quantize(palette=ColorLookup, dither=Image.Dither.NONE) for Picture in Pictures]
        Output = Arguments.output / f"Native{Name}.gif"
        Encoded[0].save(Output, save_all=True, append_images=Encoded[1:], loop=0,
                        duration=[100] * 24 + [600], disposal=2, optimize=False)
        Origin["OutputSha256"][Output.name] = hashlib.sha256(Output.read_bytes()).hexdigest()
        for Tick in (0, 8, 10):
            shutil.copyfile(Arguments.source / f"Mode{Mode}-{Tick}.png", Arguments.output / f"{Name}-{Tick}.png")
        print(f"Encoded {Output}: 25 native samples, labelled 3x slow motion")
    (Arguments.output / "CaptureOrigin.json").write_text(json.dumps(Origin, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    Main()
