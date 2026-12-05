#============================================================================================================================================
#                                                       ENCODENATIVECAPTURE.PY
#============================================================================================================================================
# Encode sequential native PNG readbacks into a GIF; retain source hashes for inspection.

import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image


def Main():
    Arguments = argparse.ArgumentParser(description="Encode AutoSpace --capture-sequence PNG readbacks; requires Pillow.")
    Arguments.add_argument("InputDirectory", type=Path)
    Arguments.add_argument("OutputGif", type=Path)
    Options = Arguments.parse_args()
    Paths = sorted(Options.InputDirectory.glob("Capture-*.png"))
    if len(Paths) < 2:
        Arguments.error("At least two native PNG readbacks are required.")

    Images = []
    SourceHashes = []
    for Pathname in Paths:
        with Image.open(Pathname) as Source:
            Images.append(Source.convert("RGB"))
        SourceHashes.append({"Png": Pathname.name, "Sha256": hashlib.sha256(Pathname.read_bytes()).hexdigest()})
    if len({Entry["Sha256"] for Entry in SourceHashes}) < 2:
        Arguments.error("All source PNGs are identical; refusing to encode a static capture as motion.")
    if any(Source.size != Images[0].size for Source in Images):
        Arguments.error("Native image extents must match.")

    Width, Height = Images[0].size
    ColourSamples = Image.new("RGB", (Width, Height * len(Images)))
    for Ordinal, Source in enumerate(Images):
        ColourSamples.paste(Source, (0, Ordinal * Height))
    GifColours = ColourSamples.quantize(colors=256)
    EncodedImages = [Source.quantize(palette=GifColours, dither=Image.Dither.NONE) for Source in Images]
    # Native capture interval = four 60 Hz simulation ticks. GIF delays have 10 ms resolution.
    Durations = [round((Ordinal + 1) * 20 / 3) * 10 - round(Ordinal * 20 / 3) * 10 for Ordinal in range(len(Images))]
    Options.OutputGif.parent.mkdir(parents=True, exist_ok=True)
    EncodedImages[0].save(
        Options.OutputGif,
        save_all=True,
        append_images=EncodedImages[1:],
        duration=Durations,
        loop=0,
        disposal=2,
        optimize=False,
    )
    Manifest = {
        "Description": "Native PNG readbacks encoded without drawn additions; GIF colour quantization only.",
        "WidthPx": Width,
        "HeightPx": Height,
        "ImageCount": len(Images),
        "SimulationTickInterval": 4,
        "SimulationTickHz": 60,
        "PlaybackDurationMilliseconds": sum(Durations),
        "GifSha256": hashlib.sha256(Options.OutputGif.read_bytes()).hexdigest(),
        "Sources": SourceHashes,
    }
    Options.OutputGif.with_suffix(".json").write_text(json.dumps(Manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Encoded {len(Images)} native images, {Width}x{Height}, {sum(Durations)} ms: {Options.OutputGif}")


if __name__ == "__main__":
    Main()
