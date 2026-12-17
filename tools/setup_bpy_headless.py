#!/usr/bin/env python3
"""
Make the pip-installed `bpy` (Blender-as-a-Python-module) importable on a
headless box that lacks the X11/GL system libraries.

The bpy wheel hard-links a handful of X11 client libraries (libXrender,
libXfixes, libXi, libxkbcommon, libSM, libICE, libGL).  On servers without a
desktop stack those .so files do not exist, so the dynamic loader refuses to
even import the module.  In background/headless mode Blender never actually
talks to X11 or GL, so we can satisfy the loader with tiny stub shared objects
that export exactly the symbols bpy references (a few dozen) and do nothing.

The stubs are compiled into <site-packages>/bpy/lib/, which is already on
bpy's RUNPATH ($ORIGIN/lib), so `import bpy` then works with no env vars.

Usage:
    python tools/setup_bpy_headless.py          # build + install stubs
    python tools/setup_bpy_headless.py --check  # only verify import works
"""
from __future__ import annotations

import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
import textwrap

# symbol -> stub source, per missing soname.
# "version" applies a symbol-version script (xkbcommon refs are versioned).
STUBS = {
    "libXrender.so.1": {"symbols": []},
    "libXfixes.so.3": {
        "symbols": ["XFixesHideCursor", "XFixesShowCursor"],
    },
    "libXi.so.6": {"symbols": []},
    "libxkbcommon.so.0": {
        "version": "V_0.5.0",
        "symbols": [
            "xkb_compose_state_feed", "xkb_compose_state_get_status",
            "xkb_compose_state_get_utf8", "xkb_compose_state_new",
            "xkb_compose_state_reset", "xkb_compose_state_unref",
            "xkb_compose_table_new_from_locale", "xkb_compose_table_unref",
            "xkb_context_new", "xkb_context_unref",
            "xkb_keymap_key_repeats", "xkb_keymap_mod_get_index",
            "xkb_keymap_new_from_string", "xkb_keymap_unref",
            "xkb_state_get_keymap", "xkb_state_key_get_one_sym",
            "xkb_state_key_get_utf8", "xkb_state_new",
            "xkb_state_serialize_mods", "xkb_state_unref",
            "xkb_state_update_mask",
        ],
    },
    "libSM.so.6": {"symbols": []},
    "libICE.so.6": {"symbols": []},
    "libGL.so.1": {
        "symbols": [
            "glFinish",
            "glXChooseFBConfig", "glXCreateContext", "glXCreateNewContext",
            "glXCreateWindow", "glXDestroyContext", "glXGetCurrentContext",
            "glXGetCurrentDisplay", "glXGetCurrentDrawable",
            "glXGetProcAddress", "glXGetProcAddressARB",
            "glXGetVisualFromFBConfig", "glXMakeContextCurrent",
            "glXMakeCurrent", "glXQueryContext", "glXSwapBuffers",
        ],
    },
}


def classify(sym: str, libdir: str) -> str | None:
    """Map an unresolved symbol to the stub soname that should export it.

    Returns None when some already-present library should export it (i.e. the
    failure is something else, e.g. a version mismatch).
    """
    # libraries that exist on the box and may legitimately own the symbol
    present = [
        "/lib/x86_64-linux-gnu/libX11.so.6",
        "/lib/x86_64-linux-gnu/libXext.so.6",
        "/lib/x86_64-linux-gnu/libXau.so.6",
        "/lib/x86_64-linux-gnu/libXdmcp.so.6",
        "/lib/x86_64-linux-gnu/libxcb.so.1",
    ]
    for p in present:
        if os.path.exists(p):
            r = subprocess.run(["nm", "-D", "--defined-only", p],
                               capture_output=True, text=True)
            if re.search(rf"\b{re.escape(sym)}$", r.stdout, re.M):
                return None
    if sym.startswith("XFixes"):
        return "libXfixes.so.3"
    if sym.startswith("XRender"):
        return "libXrender.so.1"
    if sym.startswith(("xkb_", "Xkb")):
        return "libxkbcommon.so.0"
    if sym.startswith(("Sm", "Smc")):
        return "libSM.so.6"
    if sym.startswith(("Ice", "_Ice")):
        return "libICE.so.6"
    if sym.startswith(("gl", "glX")):
        return "libGL.so.1"
    # libXi (XInput 1.x): device-oriented entry points
    if sym.startswith("X") and ("Device" in sym or "Extension" in sym
                                or sym in ("XListInputDevices",
                                           "XFreeDeviceList",
                                           "XGetSelectedExtensionEvents",
                                           "XSetExtensionEventMask")) \
       or sym.startswith("_Xi"):
        return "libXi.so.6"
    return "UNCLASSIFIED"


def find_bpy_libdir() -> str:
    """Locate <site-packages>/bpy/lib without importing bpy (it may be broken)."""
    import importlib.util

    spec = importlib.util.find_spec("bpy")
    if spec is None or not spec.origin:
        sys.exit("bpy is not installed — run: pip install bpy")
    libdir = os.path.join(os.path.dirname(spec.origin), "lib")
    if not os.path.isdir(libdir):
        sys.exit(f"expected bpy lib dir missing: {libdir}")
    return libdir


def build_stub(soname: str, spec: dict, outdir: str, cc: str) -> str:
    symbols = spec["symbols"]
    body = "\n".join(f"long {s}(void) {{ return 0; }}" for s in symbols)
    src = f'/* auto-generated stub for {soname} */\n{body}\n'
    if not symbols:
        src += "static int _stub_keep_alive = 1;\n"

    with tempfile.TemporaryDirectory() as td:
        cfile = os.path.join(td, "stub.c")
        with open(cfile, "w") as fh:
            fh.write(src)
        cmd = [cc, "-shared", "-fPIC", "-O2",
               f"-Wl,-soname,{soname}",
               "-o", os.path.join(outdir, soname), cfile]
        if spec.get("version"):
            vfile = os.path.join(td, "stub.map")
            with open(vfile, "w") as fh:
                fh.write(textwrap.dedent(f"""\
                    {spec["version"]} {{
                        global: {';'.join(symbols)};
                        local: *;
                    }};
                    """))
            cmd.insert(cmd.index("-o"), f"-Wl,--version-script={vfile}")
        subprocess.run(cmd, check=True, capture_output=True)
    return os.path.join(outdir, soname)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true",
                    help="only verify that import bpy works")
    ap.add_argument("--force", action="store_true",
                    help="rebuild stubs even if present")
    args = ap.parse_args()

    libdir = find_bpy_libdir()

    if not args.check:
        cc = shutil.which("cc") or shutil.which("gcc")
        if not cc:
            sys.exit("no C compiler found (need cc/gcc) to build stub libs")
        built = 0
        for soname, spec in STUBS.items():
            dest = os.path.join(libdir, soname)
            if os.path.exists(dest) and not args.force:
                continue
            build_stub(soname, spec, libdir, cc)
            built += 1
        print(f"installed {built} stub lib(s) into {libdir}")

    # verify + auto-repair: import repeatedly, stubbing any symbol the loader
    # reports as unresolved (headless mode never calls them).
    env = {k: v for k, v in os.environ.items() if k != "DISPLAY"}
    env["LD_LIBRARY_PATH"] = libdir + os.pathsep + env.get("LD_LIBRARY_PATH", "")
    cc = shutil.which("cc") or shutil.which("gcc")
    for attempt in range(60):
        r = subprocess.run([sys.executable, "-c",
                            "import bpy; print('bpy', bpy.app.version_string)"],
                           env=env, capture_output=True, text=True)
        if r.returncode == 0:
            sys.stdout.write(r.stdout)
            print("headless bpy import OK" +
                  (f" (after {attempt} repair(s))" if attempt else ""))
            return
        m = re.search(r"undefined symbol: (\w+)", r.stderr)
        if not m:
            sys.stdout.write(r.stdout)
            sys.stderr.write(r.stderr)
            sys.exit("bpy import FAILED (non-symbol error, see stderr)")
        sym = m.group(1)
        soname = classify(sym, libdir)
        if soname == "UNCLASSIFIED" or soname is None:
            sys.exit(f"unresolved symbol {sym!r} could not be classified "
                     f"(reported owner: {soname})")
        spec = STUBS[soname]
        if sym not in spec["symbols"]:
            spec["symbols"].append(sym)
        if not cc:
            sys.exit("no C compiler found (need cc/gcc)")
        build_stub(soname, spec, libdir, cc)
        print(f"  + stubbed {sym} in {soname}")
    sys.exit("bpy import still failing after 60 repair attempts")


if __name__ == "__main__":
    main()
