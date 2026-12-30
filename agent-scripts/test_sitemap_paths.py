from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import unittest
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen
from xml.etree import ElementTree


SITE = Path(__file__).resolve().parent.parent / "_site"
NAMESPACE = "{http://www.sitemaps.org/schemas/sitemap/0.9}"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class SitemapPathsTest(unittest.TestCase):
    def test_sitemap_urls_resolve_to_decoded_paths(self):
        sitemap = ElementTree.parse(SITE / "sitemap.xml")
        urls = [element.text for element in sitemap.findall(f".//{NAMESPACE}loc")]
        self.assertTrue(urls, "Sitemap contains no URLs")

        missing = []
        for url in urls:
            path = unquote(urlsplit(url).path)
            target = SITE / path.lstrip("/")
            if path.endswith("/"):
                target /= "index.html"
            if not target.is_file():
                missing.append(url)
        self.assertEqual(missing, [], "Sitemap URLs do not resolve to local files")

    def test_original_percent_encoded_article_url(self):
        handler = partial(QuietHandler, directory=str(SITE))
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            path = (
                "/2026/02/13/top-12-reasons-to-"
                "%E2%99%A5%ef%b8%8f-california-on-valentines-day/"
            )
            with urlopen(f"http://127.0.0.1:{server.server_port}{path}", timeout=10) as response:
                self.assertEqual(response.status, 200)
                self.assertIn(b"Top 12 reasons to", response.read())
        finally:
            server.shutdown()
            thread.join()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
