#!/usr/bin/env python3
"""Serve only versioned Godot export files from a dedicated directory."""

import argparse
import re
import shutil
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


VERSION = r"[0-9]+(?:\.[0-9]+){1,2}"
RELEASE_PATH = re.compile(rf"/game/releases/({VERSION})/([a-zA-Z0-9._-]+)?")
MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".pck": "application/octet-stream",
    ".png": "image/png",
    ".wasm": "application/wasm",
}


class GameHandler(BaseHTTPRequestHandler):
    """Answer GET and HEAD without indexing directories or logging visitors."""

    def log_message(self, *_args):
        pass

    def do_GET(self):
        self.serve_game(send_body=True)

    def do_HEAD(self):
        self.serve_game(send_body=False)

    def serve_game(self, send_body):
        """Resolve the active release or stream a known Godot file."""
        path = urlsplit(self.path).path
        root = self.server.release_root
        if path in ("/game", "/game/"):
            # Redirect to a versioned URL so a release switch cannot mix the
            # old HTML with a different version's JavaScript, PCK or WASM.
            try:
                version = (root / "active").read_text(encoding="ascii").strip()
            except (OSError, UnicodeError):
                version = ""
            if not re.fullmatch(VERSION, version) or not (root / version / "index.html").is_file():
                self.send_error(503)
                return
            self.send_response(302)
            self.send_header("Location", f"/game/releases/{version}/")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        release = RELEASE_PATH.fullmatch(path)
        if release is None:
            self.send_error(404)
            return
        version, name = release.groups()
        file = root / version / (name or "index.html")
        mime = MIME_TYPES.get(file.suffix)
        # Reject symlinks as well as unfamiliar file names. Even an accidental
        # symlink or operator file in the export directory must stay private.
        if not mime or not file.name.startswith("index.") or file.resolve() != file or not file.is_file():
            self.send_error(404)
            return
        try:
            with file.open("rb") as payload:
                self.send_response(200)
                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(file.stat().st_size))
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.end_headers()
                if send_body:
                    shutil.copyfileobj(payload, self.wfile)
        except (BrokenPipeError, ConnectionResetError):
            # Reloads and closed tabs can interrupt a large WASM transfer.
            return


def main():
    """Start the loopback listener. The tunnel is its only public entry point."""
    parser = argparse.ArgumentParser()
    parser.add_argument("release_root", type=Path)
    parser.add_argument("--port", type=int, default=8139)
    options = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", options.port), GameHandler) as server:
        server.release_root = options.release_root.resolve(strict=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
