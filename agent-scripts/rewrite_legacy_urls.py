#!/usr/bin/env python3
"""Replace legacy Gov40 URL prefixes in archived text resources."""

import argparse
from pathlib import Path
import re


SITE = Path(__file__).resolve().parent.parent / "_site"
TEXT_SUFFIXES = {".html", ".css", ".js", ".svg", ".xml", ".txt"}
BOUNDARY = rb"(?=$|[^a-z0-9.-])"
REWRITES = (
    (rb"(?:https?:)?//www\.archive\.gov\.ca\.gov/archive/gov40" + BOUNDARY,
     b"https://www.gov40.archive.gov.ca.gov"),
    (rb"(?:https?:)?//www\.gov\.ca\.gov" + BOUNDARY,
     b"https://www.gov40.archive.gov.ca.gov"),
    (re.escape(rb"https:\/\/www.archive.gov.ca.gov\/archive\/gov40") + BOUNDARY,
     rb"https:\/\/www.gov40.archive.gov.ca.gov"),
    (re.escape(rb"https:\/\/www.gov.ca.gov") + BOUNDARY,
     rb"https:\/\/www.gov40.archive.gov.ca.gov"),
    (rb"https%3a%2f%2fwww\.archive\.gov\.ca\.gov%2farchive%2fgov40" + BOUNDARY,
     b"https%3A%2F%2Fwww.gov40.archive.gov.ca.gov"),
    (rb"https%3a%2f%2fwww\.gov\.ca\.gov" + BOUNDARY,
     b"https%3A%2F%2Fwww.gov40.archive.gov.ca.gov"),
)
PATTERNS = [(re.compile(pattern, re.IGNORECASE), replacement) for pattern, replacement in REWRITES]


def rewrite(data):
    count = 0
    for pattern, replacement in PATTERNS:
        data, matches = pattern.subn(lambda _match: replacement, data)
        count += matches
    return data, count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=SITE, help="Site directory")
    parser.add_argument("--write", action="store_true", help="Write changes instead of previewing")
    args = parser.parse_args()
    if not args.site.is_dir():
        parser.error(f"site directory does not exist: {args.site}")

    files = 0
    replacements = 0
    for path in args.site.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in TEXT_SUFFIXES:
            continue
        data = path.read_bytes()
        updated, count = rewrite(data)
        if count:
            files += 1
            replacements += count
            if args.write:
                path.write_bytes(updated)
    action = "Updated" if args.write else "Would update"
    print(f"{action} {replacements} URL prefixes in {files} files.")


if __name__ == "__main__":
    main()
