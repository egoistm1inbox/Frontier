#==========================================================================================================================================
#                                                            SERVE.PY
#==========================================================================================================================================
# 🧩 Static server for the studio kit viewer. Serves the repository root so the page can reach both
#    Tools/StudioKitViewer/ and Content/, with the MIME types and headers a glTF viewer needs.
#
#    python3 Tools/StudioKitViewer/Serve.py [--port 8080] [--host 0.0.0.0]

import argparse
import functools
import mimetypes
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RepositoryRoot = Path(__file__).resolve().parents[2]
Landing = '/Tools/StudioKitViewer/index.html'

mimetypes.add_type('model/gltf-binary', '.glb')
mimetypes.add_type('model/gltf+json', '.gltf')
mimetypes.add_type('text/javascript', '.js')
mimetypes.add_type('text/plain', '.solidarc')
mimetypes.add_type('text/plain', '.obj')
mimetypes.add_type('text/plain', '.mtl')


class ViewerHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

    def do_GET(self):
        if self.path in ('/', '/index.html'):
            self.send_response(302)
            self.send_header('Location', Landing)
            self.end_headers()
            return
        super().do_GET()

    def log_message(self, Format, *Arguments):
        Message = Format % Arguments
        if ' 200 ' in Message or ' 302 ' in Message:
            return                                                                           # only shout about faults
        print('  %s' % Message)


def Main():
    Parser = argparse.ArgumentParser(description='Serve the studio kit viewer.')
    Parser.add_argument('--port', type=int, default=8080)
    Parser.add_argument('--host', default='0.0.0.0')
    Options = Parser.parse_args()

    Manifest = RepositoryRoot / 'Content' / 'Geometry' / 'StudioKit' / 'StudioKitManifest.json'
    if not Manifest.exists():
        print('No manifest yet — run: python3 Automation/StudioKit/BuildStudioKit.py')

    Handler = functools.partial(ViewerHandler, directory=str(RepositoryRoot))
    Server = ThreadingHTTPServer((Options.host, Options.port), Handler)
    print('Studio kit viewer on http://%s:%d%s' % (Options.host, Options.port, Landing))
    print('Serving %s' % RepositoryRoot)
    Server.serve_forever()


if __name__ == '__main__':
    Main()
