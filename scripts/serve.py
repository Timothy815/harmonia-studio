"""Serve only the local site, with fresh bytes even for conditional requests."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys

SITE = Path(__file__).resolve().parents[1] / "site"


class DevelopmentHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE), **kwargs)

    def send_head(self):
        # The default handler can answer 304 for edits within the same second.
        for key in ("If-Modified-Since", "If-None-Match"):
            del self.headers[key]
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), DevelopmentHandler) as server:
        server.serve_forever()
