#!/usr/bin/env python3
"""Convert relative HTML href paths to root-relative paths."""

import argparse
import html
from html.parser import HTMLParser
from pathlib import Path
import re
import sys
from urllib.parse import urljoin

from rewrite_legacy_images import ATTRIBUTE


SITE = Path(__file__).resolve().parent.parent / "_site"
SCHEME = re.compile(r"^[a-z][a-z0-9+.-]*:", re.I)
ENCODED_DOT = re.compile(r"%2e", re.I)


def root_href(value, page):
    stripped = value.strip("\t\n\f\r ")
    if not stripped:
        return value
    decoded = html.unescape(stripped)
    if decoded.startswith(("/", "#", "?")) or SCHEME.match(decoded):
        return value
    path = re.split(r"[?#]", stripped, maxsplit=1)[0]
    if html.unescape(path) != path or "\\" in path or ENCODED_DOT.search(path):
        raise ValueError(f"Unsupported relative href: {value!r}")
    resolved = urljoin("/" + page, path)
    start = len(value) - len(value.lstrip("\t\n\f\r "))
    return value[:start] + resolved + stripped[len(path):] + value[start + len(stripped):]


class HrefRewriter(HTMLParser):
    def __init__(self, content, page):
        super().__init__(convert_charrefs=False)
        self.content = content
        self.page = page
        self.line_starts = [0] + [match.end() for match in re.finditer("\n", content)]
        self.edits = []

    def handle_starttag(self, tag, attrs):
        if tag == "base":
            raise ValueError("HTML base elements require special URL resolution")
        raw = self.get_starttag_text()
        line, column = self.getpos()
        offset = self.line_starts[line - 1] + column
        tag_name_end = re.match(r"<\s*[^\s/>]+", raw).end()
        for attribute in ATTRIBUTE.finditer(raw, tag_name_end):
            if attribute.group("name").lower() != "href":
                continue
            group = next(
                (name for name in ("double", "single", "bare") if attribute.group(name) is not None),
                None,
            )
            if group is None:
                continue
            value = attribute.group(group)
            replacement = root_href(value, self.page)
            if replacement != value:
                base = "https://archive.invalid/" + self.page
                if urljoin(base, html.unescape(value).strip()) != urljoin(
                    base, html.unescape(replacement).strip()
                ):
                    raise ValueError(f"Rewritten href changes destination: {value!r}")
                self.edits.append((offset + attribute.start(group), offset + attribute.end(group), replacement))

    handle_startendtag = handle_starttag

    def rewritten(self):
        parts = []
        position = 0
        for start, end, replacement in self.edits:
            parts.extend((self.content[position:start], replacement))
            position = end
        parts.append(self.content[position:])
        return "".join(parts)


def run(site, write):
    files = changes = scanned = 0
    for path in sorted(site.rglob("*.html")):
        if path.is_symlink():
            raise ValueError(f"Refusing to edit symlink: {path}")
        scanned += 1
        original = path.read_bytes()
        content = original.decode("utf-8", errors="surrogateescape")
        page = path.relative_to(site).as_posix()
        parser = HrefRewriter(content, page)
        try:
            parser.feed(content)
            parser.close()
        except (ValueError, AssertionError) as error:
            raise ValueError(f"Could not process {page}: {error}") from error
        if parser.edits:
            files += 1
            changes += len(parser.edits)
            if write:
                if path.read_bytes() != original:
                    raise RuntimeError(f"File changed while processing: {page}")
                path.write_bytes(parser.rewritten().encode("utf-8", errors="surrogateescape"))
    print(f"{'Updated' if write else 'Would update'} {changes} hrefs in {files} of {scanned} HTML files.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=SITE, help="Site directory")
    parser.add_argument("--write", action="store_true", help="Update files instead of previewing")
    args = parser.parse_args()
    site = args.site.resolve(strict=True)
    if not site.is_dir():
        parser.error(f"Not a directory: {site}")
    run(site, args.write)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError) as error:
        print(f"Error: {error}", file=sys.stderr)
        sys.exit(1)
