from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).with_name("rewrite_relative_hrefs.py")


class RewriteRelativeHrefsTest(unittest.TestCase):
    def test_preview_write_and_idempotence(self):
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            page = site / "2024" / "01" / "02" / "article" / "index.html"
            page.parent.mkdir(parents=True)
            original = (
                '<!-- <a href="../comment"> -->\r\n'
                '<script>const text = \'<a href="../script">\';</script>\r\n'
                '<link href="../../../../wp-includes/js/thickbox/thickbox.css?ver=7.1.5">\r\n'
                "<a data-href='../ignored' HREF='../next/?a=1&amp;b=2#top'>Next</a>\r\n"
                '<a href="child">Child</a><a href=./>Current</a>\r\n'
                '<a href="#section"><a href="?preview=1"><a href="/root">'
                '<a href="//example.com"><a href="mailto:test@example.com">'
                '<a href="https://example.com"><a href="">\r\n'
            ).encode()
            page.write_bytes(original)
            self.assertIn("4 hrefs in 1 of 1 HTML files", self.run_script(site).stdout)
            self.assertEqual(page.read_bytes(), original)
            self.run_script(site, "--write")
            updated = page.read_bytes()
            self.assertIn(b'href="/wp-includes/js/thickbox/thickbox.css?ver=7.1.5"', updated)
            self.assertIn(b"HREF='/2024/01/02/next/?a=1&amp;b=2#top'", updated)
            self.assertIn(b'href="/2024/01/02/article/child"', updated)
            self.assertIn(b'href=/2024/01/02/article/', updated)
            self.assertIn(b'data-href=\'../ignored\'', updated)
            self.assertIn(b'<!-- <a href="../comment"> -->', updated)
            self.assertIn(b'const text = \'<a href="../script">\';', updated)
            self.assertIn(b'<a href="#section"><a href="?preview=1"><a href="/root">', updated)
            self.assertIn(b'<a href="//example.com"><a href="mailto:test@example.com">', updated)
            self.assertEqual(updated.count(b"\r\n"), original.count(b"\r\n"))
            self.assertIn("0 hrefs in 0 of 1 HTML files", self.run_script(site).stdout)

    def test_unsupported_resolution_is_reported(self):
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            page = site / "index.html"
            for content in ('<base href="/other/"><a href="child">',
                            '<a href="%2e%2e/child">'):
                page.write_text(content)
                result = self.run_script(site, "--write", check=False)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(page.read_text(), content)

    @staticmethod
    def run_script(site, *args, check=True):
        return subprocess.run(
            [sys.executable, str(SCRIPT), "--site", str(site), *args],
            check=check, capture_output=True, text=True,
        )


if __name__ == "__main__":
    unittest.main()
