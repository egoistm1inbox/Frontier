#!/usr/bin/env python3
"""Dev server for Frontier OS: static files with caching disabled.

Plain `python3 -m http.server` sends no Cache-Control header, so browsers
cache ES modules heuristically. After an update, an open tab can then mix old
and new modules. This server sends `no-store` so every reload gets fresh files.

    python3 tools/serve.py [port]      # default 8080, binds 0.0.0.0
"""
import functools
import http.server
import os
import sys


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):
        # Show the real client (the preview proxy forwards it) so stale tabs are easy to spot.
        who = self.headers.get('X-Forwarded-For', self.client_address[0]) if hasattr(self, 'headers') and self.headers else self.client_address[0]
        sys.stderr.write(f"{self.log_date_time_string()} {who} {fmt % args}\n")


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    handler = functools.partial(NoCacheHandler, directory=root)
    with http.server.ThreadingHTTPServer(('0.0.0.0', port), handler) as srv:
        print(f'Frontier OS on http://localhost:{port}  (root: {root}, caching off)')
        srv.serve_forever()
