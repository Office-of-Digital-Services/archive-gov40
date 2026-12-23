import functools
from http.server import ThreadingHTTPServer
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
import urllib.error
import urllib.request

import preview_2019
from preview_2019 import PreviewHandler


class PreviewTest(unittest.TestCase):
    def test_preview_starts_with_only_non_2019_generated_pages(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "_site").mkdir()
            (root / ".preview-2019" / "2020").mkdir(parents=True)
            with patch.object(preview_2019, "ROOT", root), \
                    patch("sys.argv", ["preview_2019.py"]), \
                    patch.object(preview_2019, "ThreadingHTTPServer") as server:
                preview_2019.main()
                server.return_value.__enter__.return_value.serve_forever.assert_called_once()

    def test_generated_pages_override_archive_and_missing_pages_do_not_fall_back(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / "archive"
            preview = root / "preview"
            for base in (archive, preview):
                (base / "2019" / "article").mkdir(parents=True)
            (archive / "2019" / "article" / "index.html").write_text("archive")
            (preview / "2019" / "article" / "index.html").write_text("generated")
            (archive / "2019" / "missing").mkdir()
            (archive / "2019" / "missing" / "index.html").write_text("not generated")
            (archive / "2019" / "article" / "image.png").write_bytes(b"asset")
            (archive / "index.html").write_text("home")
            for base in (archive, preview):
                (base / "2020" / "article").mkdir(parents=True)
            (archive / "2020" / "article" / "index.html").write_text("old page")
            (preview / "2020" / "article" / "index.html").write_text("copied page")
            (archive / "2020" / "other").mkdir()
            (archive / "2020" / "other" / "index.html").write_text("other page")
            handler = functools.partial(PreviewHandler, directory=archive, preview_directory=preview)
            with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
                thread = threading.Thread(target=server.serve_forever)
                thread.start()
                try:
                    base = f"http://127.0.0.1:{server.server_port}"
                    for url, expected in (
                        ("/2019/article/", b"generated"),
                        ("/2019/article/index.html", b"generated"),
                        ("/2019/article/image.png", b"asset"),
                        ("/2020/article/", b"copied page"),
                        ("/2020/article", b"copied page"),
                        ("/2020/article/index.html", b"copied page"),
                        ("/2020/other/", b"other page"),
                        ("/", b"home"),
                    ):
                        with urllib.request.urlopen(base + url) as response:
                            self.assertEqual(response.read(), expected)
                    (preview / "index.html").write_text("copied home")
                    with urllib.request.urlopen(base + "/") as response:
                        self.assertEqual(response.read(), b"copied home")
                    with self.assertRaises(urllib.error.HTTPError) as error:
                        urllib.request.urlopen(base + "/2019/missing/")
                    self.assertEqual(error.exception.code, 404)
                    error.exception.close()
                finally:
                    server.shutdown()
                    thread.join()


if __name__ == "__main__":
    unittest.main()
