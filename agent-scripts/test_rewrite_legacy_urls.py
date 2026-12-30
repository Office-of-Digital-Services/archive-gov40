from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).with_name("rewrite_legacy_urls.py")


class RewriteLegacyUrlsTest(unittest.TestCase):
    def test_preview_write_and_idempotence(self):
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            page = site / "index.html"
            original = (
                b'<link rel="canonical" href="https://www.gov.ca.gov/a/?q=1#x">\r\n'
                b'<a href="https://www.archive.gov.ca.gov/archive/gov40/a/">link</a>\r\n'
                b'<a href="//www.gov.ca.gov/a/">link</a>\r\n'
                b'<a href="https://www.gov.ca.gov.example/a/">other</a>\r\n'
                b'<a href="https://www.archive.gov.ca.gov/archive/gov400/a/">other</a>\r\n'
                b'https%3a%2f%2fwww.gov.ca.gov%2Fa%2F\r\n'
                b'https%3A%2F%2Fwww.archive.gov.ca.gov%2Farchive%2Fgov40%2Fa%2F\r\n'
                b'https:\\/\\/www.gov.ca.gov\\/a\\/\r\n'
                b'https:\\/\\/www.archive.gov.ca.gov\\/archive\\/gov40\\/a\\/\r\n'
                b'["https://www.gov.ca.gov"]\r\n'
            )
            page.write_bytes(original)
            css = site / "style.css"
            css.write_bytes(b'url(https://www.gov.ca.gov/image.png)')
            binary = site / "file.pdf"
            binary.write_bytes(b'https://www.gov.ca.gov/a/')

            self.assertIn("Would update 9 URL prefixes in 2 files.", self.run_script(site).stdout)
            self.assertEqual(page.read_bytes(), original)
            self.run_script(site, "--write")
            updated = page.read_bytes()
            self.assertIn(b'href="https://www.gov40.archive.gov.ca.gov/a/?q=1#x"', updated)
            self.assertIn(b'href="https://www.gov40.archive.gov.ca.gov/a/"', updated)
            self.assertIn(b'https://www.gov.ca.gov.example/a/', updated)
            self.assertIn(b'https://www.archive.gov.ca.gov/archive/gov400/a/', updated)
            self.assertEqual(updated.count(b'https%3A%2F%2Fwww.gov40.archive.gov.ca.gov%2Fa%2F'), 2)
            self.assertEqual(updated.count(b'https:\\/\\/www.gov40.archive.gov.ca.gov\\/a\\/'), 2)
            self.assertIn(b'["https://www.gov40.archive.gov.ca.gov"]', updated)
            self.assertEqual(updated.count(b'\r\n'), original.count(b'\r\n'))
            self.assertEqual(css.read_bytes(), b'url(https://www.gov40.archive.gov.ca.gov/image.png)')
            self.assertEqual(binary.read_bytes(), b'https://www.gov.ca.gov/a/')
            self.assertIn("Would update 0 URL prefixes in 0 files.", self.run_script(site).stdout)

    @staticmethod
    def run_script(site, *args):
        return subprocess.run(
            [sys.executable, str(SCRIPT), "--site", str(site), *args],
            check=True, capture_output=True, text=True,
        )


if __name__ == "__main__":
    unittest.main()
