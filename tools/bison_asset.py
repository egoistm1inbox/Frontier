#!/usr/bin/env python3
"""Extract the textured bison from the user's Blender 5 file (no Blender GUI required).

Usage: python tools/bison_asset.py /path/to/Bison.blend [output-directory]
The input is not checked in; output defaults to .arena/bison. Install the optional
conversion dependencies with: python -m pip install blender-asset-tracer numpy zstandard
"""
import argparse
import struct
from pathlib import Path

import numpy as np
from blender_asset_tracer import blendfile


def extract(source, output):
    output.mkdir(parents=True, exist_ok=True)
    with blendfile.BlendFile(source) as bfile:
        mesh = next(block for block in bfile.blocks if block.code == b'ME' and b'tripo_mesh_' in block.id_name)
        attrs = mesh.get_pointer((b'attribute_storage', b'dna_attributes'))
        values = {}
        for i in range(mesh.get((b'attribute_storage', b'dna_attributes_num'))):
            # get_pointer does not expose array_index, so use the raw pointer instead.
            name = bfile.dereference_pointer(attrs.get(b'name', array_index=i)).as_string()
            data = bfile.dereference_pointer(attrs.get(b'data', array_index=i))
            values[name] = bfile.dereference_pointer(data.get(b'data')).raw_data()
        positions = np.frombuffer(values['position'], dtype='<f4').reshape(-1, 3)
        corners = np.frombuffer(values['.corner_vert'], dtype='<i4')
        corner_uv = np.frombuffer(values['UVMap'], dtype='<f4').reshape(-1, 2)
        # Blender stores a UV per corner; this asset has identical UVs at each vertex's corners.
        uv = np.full((len(positions), 2), np.nan, dtype='<f4')
        uv[corners] = corner_uv
        if not np.isfinite(uv).all():
            raise ValueError('Unreferenced vertices found in the bison mesh')
        if not np.array_equal(uv[corners], corner_uv):
            raise ValueError('This asset has corner-specific UVs; update the extraction code')
        if len(corners) != mesh.get(b'totpoly') * 3:
            raise ValueError('The bison mesh must be triangulated')
        raw = struct.pack('<II', len(positions), len(corners))
        raw += positions.astype('<f4').tobytes() + uv.astype('<f4').tobytes() + corners.astype('<i4').tobytes()
        (output / 'raw.bin').write_bytes(raw)
        for block in bfile.blocks:
            if block.code != b'IM' or not block.id_name or b'a2ab2324' not in block.id_name:
                continue
            packed = block.get_pointer(b'packedfile')
            if not packed:
                continue
            data = packed.get_pointer(b'data').raw_data()
            name = block.id_name.decode().split('_')[0][2:].lower()
            (output / (name + '.jpg')).write_bytes(data)
        print(f'{len(positions):,} vertices, {len(corners) // 3:,} triangles; packed color, normal and ORM maps extracted')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path, nargs='?', default=Path('.arena/bison'))
    args = parser.parse_args()
    extract(args.source, args.output)
