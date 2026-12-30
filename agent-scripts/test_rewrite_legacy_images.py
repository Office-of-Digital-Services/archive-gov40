import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).with_name("rewrite_legacy_images.py")
LEGACY = "https://www.archive.gov.ca.gov/archive/gov40/"


class RewriteLegacyImagesTest(unittest.TestCase):
    def test_dry_run_write_missing_report_and_idempotence(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            site = root / "site"
            site.mkdir()
            (site / "images").mkdir()
            (site / "images" / "present image.jpg").write_bytes(b"image")
            page = site / "index.html"
            original = (
                f'<!-- <img src="{LEGACY}comment.jpg"> -->\r\n'
                f'<script>const text = \'<img src="{LEGACY}script.jpg">\';</script>\r\n'
                f'<a href="{LEGACY}other.jpg">link</a>\r\n'
                f'<IMG alt="> {LEGACY}alt.jpg" src="{LEGACY}images/present%20image.jpg?v=1&amp;x=2#top" '
                f"srcset='{LEGACY}images/present%20image.jpg 1x, "
                f"{LEGACY}missing.jpg 2x, https://example.com/other.jpg 3x' "
                f'data-lazy-src="//www.archive.gov.ca.gov/archive/gov40/lazy.jpg">\r\n'
                f'<img src="https://example.com/?url={LEGACY}not-a-match.jpg">\r\n'
            ).encode()
            page.write_bytes(original)
            dry = self.run_script(site)
            self.assertIn("4 image URLs in 1 of 1 HTML files", dry.stdout)
            self.assertEqual(page.read_bytes(), original)
            report = root / "report.json"
            result = self.run_script(site, "--write", "--report", str(report))
            self.assertIn("Missing local image URLs: 2 (2 references)", result.stdout)
            updated = page.read_bytes().decode()
            self.assertIn('src="/images/present%20image.jpg?v=1&amp;x=2#top"', updated)
            self.assertIn("srcset='/images/present%20image.jpg 1x, /missing.jpg 2x, ", updated)
            self.assertIn('data-lazy-src="/lazy.jpg"', updated)
            self.assertIn(f'alt="> {LEGACY}alt.jpg"', updated)
            self.assertIn(f'<!-- <img src="{LEGACY}comment.jpg"> -->', updated)
            self.assertIn(f'<a href="{LEGACY}other.jpg">', updated)
            self.assertIn(f"const text = '<img src=\"{LEGACY}script.jpg\">'", updated)
            self.assertIn(f"https://example.com/?url={LEGACY}not-a-match.jpg", updated)
            self.assertEqual(updated.count("\r\n"), original.count(b"\r\n"))
            details = json.loads(report.read_text())
            self.assertEqual(set(details["missing_images"]), {"/missing.jpg", "/lazy.jpg"})
            self.assertEqual(details["missing_images"]["/missing.jpg"]["references"][0]["attribute"], "srcset")
            self.assertIn("0 image URLs in 0 of 1 HTML files", self.run_script(site).stdout)

    def test_report_must_not_overwrite_existing_file_or_live_under_site(self):
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory) / "site"
            site.mkdir()
            page = site / "index.html"
            original = f'<img src="{LEGACY}missing.jpg">'
            page.write_text(original)
            report = Path(directory) / "existing.json"
            report.write_text("existing")
            for target in (report, site / "report.json"):
                result = self.run_script(site, "--write", "--report", str(target), check=False)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(page.read_text(), original)
            self.assertEqual(report.read_text(), "existing")

    @staticmethod
    def run_script(site, *args, check=True):
        return subprocess.run(
            [sys.executable, str(SCRIPT), "--site", str(site), *args],
            check=check, capture_output=True, text=True,
        )


if __name__ == "__main__":
    unittest.main()
