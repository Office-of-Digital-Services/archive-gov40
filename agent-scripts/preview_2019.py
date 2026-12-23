#!/usr/bin/env python3
"""Serve prototype pages with other assets from the existing archive."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parent.parent


class PreviewHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, directory, preview_directory, **kwargs):
        self.preview_directory = Path(preview_directory)
        super().__init__(*args, directory=str(directory), **kwargs)

    def translate_path(self, url):
        original = Path(super().translate_path(url))
        relative = original.relative_to(self.directory)
        pathname = unquote(urlsplit(url).path)
        is_page = pathname.endswith("/") or pathname.lower().endswith(".html")
        generated = self.preview_directory / relative
        if relative.parts and relative.parts[0] == "2019" and (is_page or len(relative.parts) == 1):
            return str(generated)
        if (is_page and generated.is_file()) or (generated.is_dir() and (generated / "index.html").is_file()):
            return str(generated)
        return str(original)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8001)
    args = parser.parse_args()
    site = ROOT / "_site"
    preview = ROOT / ".preview-2019"
    if not site.is_dir() or not preview.is_dir():
        parser.error("Archive or generated prototype is missing; run npm run build in prototype-2019 first.")
    handler = partial(PreviewHandler, directory=site, preview_directory=preview)
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"Preview: http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
