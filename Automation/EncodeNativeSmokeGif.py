#!/usr/bin/env python3
"""Encode native Vulkan PNG readbacks without synthesizing intermediate smoke images.

Requires Pillow. Capture first with:
  Build/VehicleTyreSmokeValidation --gpu Build/CompiledShaders Build/SmokeGifClean
"""

from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import shutil

from PIL import Image


def EncodeSmokeSequence(Source: pathlib.Path, Output: pathlib.Path) -> None:
    Output.mkdir(parents=True, exist_ok=True)
    Evidence: dict[str, object] = {
        "Description": "Actual native Vulkan readbacks; two cameras of the same isolated smoke test, not driving footage.",
        "SamplesPerView": 90,
        "SamplesPerSimulatedSecond": 15,
        "DurationMilliseconds": 6000,
        "Dimensions": [642, 362],
        "Processing": "Shared GIF palette quantization only; no crossfades, optical interpolation, painted smoke or extra images.",
        "Readbacks": {},
        "Outputs": {},
    }
    for View, Name in enumerate(("Quarter", "Side")):
        Pictures = []
        for Tick in range(2, 181, 2):
            Path = Source / f"View{View}-{Tick}.png"
            with Image.open(Path) as Picture:
                if Picture.size != (642, 362):
                    raise ValueError(f"Unexpected native dimensions: {Path}: {Picture.size}")
                Pictures.append(Picture.convert("RGB"))
            Evidence["Readbacks"][Path.name] = hashlib.sha256(Path.read_bytes()).hexdigest()
        # A common palette avoids independent per-picture palette flicker.
        PaletteSheet = Image.new("RGB", (642, 362 * 9))
        for Index, Picture in enumerate(Pictures[::10]):
            PaletteSheet.paste(Picture, (0, 362 * Index))
        Palette = PaletteSheet.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
        Encoded = [Picture.quantize(palette=Palette, dither=Image.Dither.NONE) for Picture in Pictures]
        GifPath = Output / f"NativeSmoke{Name}.gif"
        Encoded[0].save(
            GifPath, save_all=True, append_images=Encoded[1:], loop=0,
            duration=[70, 60, 70] * 30, disposal=2, optimize=False,
        )
        with Image.open(GifPath) as Gif:
            Duration = 0
            for Index in range(Gif.n_frames):
                Gif.seek(Index)
                Duration += Gif.info["duration"]
            if Duration != 6000 or Gif.info.get("loop") != 0:
                raise ValueError(f"Unexpected GIF timing: {GifPath}: {Duration}ms")
            Evidence["Outputs"][GifPath.name] = {
                "Sha256": hashlib.sha256(GifPath.read_bytes()).hexdigest(),
                "EncodedPictures": Gif.n_frames,
                "DurationMilliseconds": Duration,
            }
        for Tick in (30, 60, 90):
            shutil.copyfile(Source / f"View{View}-{Tick}.png", Output / f"Preview{Name}-{Tick}.png")
        print(f"Encoded {GifPath}: 90 native samples / 6 simulated seconds")
    (Output / "AnimationOrigin.json").write_text(json.dumps(Evidence, indent=2) + "\n", encoding="utf-8")


def Main() -> None:
    Parser = argparse.ArgumentParser(description=__doc__)
    Parser.add_argument("--source", type=pathlib.Path, required=True)
    Parser.add_argument("--output", type=pathlib.Path,
                        default=pathlib.Path("Exhibits/Images/VehicleTyreFluid/Transport"))
    Arguments = Parser.parse_args()
    EncodeSmokeSequence(Arguments.source, Arguments.output)


if __name__ == "__main__":
    Main()
