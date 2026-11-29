#!/usr/bin/env python3
"""Zero-dependency HTTP/1.1 preview server bound to 0.0.0.0 with WebGPU/.wgsl/.facet/.ies MIME support."""

import argparse
import mimetypes
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

mimetypes.add_type("text/plain", ".wgsl")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/octet-stream", ".facet")
mimetypes.add_type("application/octet-stream", ".bin")
mimetypes.add_type("text/plain", ".ies")


class StudioNoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description="Serve WebGPU 3D Surfel GI Studio")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8080)
    args = parser.parse_args()

    root_dir = os.path.dirname(os.path.abspath(__file__))
    os.chdir(root_dir)
    server = ThreadingHTTPServer((args.host, args.port), StudioNoCacheHandler)
    print(f"AutoSpace 3D Surfel GI WebGPU Server listening on http://{args.host}:{args.port}/", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
