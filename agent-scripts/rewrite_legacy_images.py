#!/usr/bin/env python3
"""Rewrite legacy Gov40 image URLs without reserializing archived HTML."""

import argparse
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urlsplit


SITE = Path(__file__).resolve().parent.parent / "_site"
PREFIX = re.compile(r"(?:https?:)?//(?:www\.)?archive\.gov\.ca\.gov/archive/gov40/", re.I)
ATTRIBUTE = re.compile(
    r"""(?P<name>[^\s"'<>/=]+)(?:\s*=\s*(?:"(?P<double>[^"]*)"|'(?P<single>[^']*)'|(?P<bare>[^\s"'=<>`]+)))?"""
)
SINGLE_URL_ATTRIBUTES = {"src", "data-src", "data-lazy-src"}
SRCSET_ATTRIBUTES = {"srcset", "data-srcset", "data-lazy-srcset"}
SPACE = "\t\n\f\r "


def srcset_urls(value):
    """Yield URL ranges using the srcset candidate and descriptor boundaries."""
    position = 0
    while position < len(value):
        while position < len(value) and value[position] in SPACE + ",":
            position += 1
        start = position
        while position < len(value) and value[position] not in SPACE:
            position += 1
        end = position
        while end > start and value[end - 1] == ",":
            end -= 1
        if end > start:
            yield start, end
        if end != position:
            continue
        depth = 0
        while position < len(value):
            char = value[position]
            if char == "(":
                depth += 1
            elif char == ")":
                depth -= 1
                if depth < 0:
                    raise ValueError("Invalid srcset descriptor")
            elif char == "," and depth == 0:
                position += 1
                break
            position += 1
        if depth:
            raise ValueError("Invalid srcset descriptor")


class ImageRewriter(HTMLParser):
    def __init__(self, content, record):
        super().__init__(convert_charrefs=False)
        self.content = content
        self.record = record
        self.line_starts = [0] + [match.end() for match in re.finditer("\n", content)]
        self.edits = []

    def handle_starttag(self, tag, attrs):
        if tag != "img":
            return
        raw = self.get_starttag_text()
        line, column = self.getpos()
        tag_start = self.line_starts[line - 1] + column
        tag_name_end = re.match(r"<\s*img\b", raw, re.I).end()
        for attribute in ATTRIBUTE.finditer(raw, tag_name_end):
            name = attribute.group("name").lower()
            if name not in SINGLE_URL_ATTRIBUTES | SRCSET_ATTRIBUTES:
                continue
            group = next(
                (group for group in ("double", "single", "bare") if attribute.group(group) is not None),
                None,
            )
            if group is None:
                continue
            value = attribute.group(group)
            if not PREFIX.search(value):
                continue
            ranges = srcset_urls(value) if name in SRCSET_ATTRIBUTES else [(0, len(value))]
            for start, end in ranges:
                url = value[start:end]
                prefix = PREFIX.match(url)
                if not prefix:
                    continue
                rewritten = "/" + url[prefix.end():]
                self.record(name, url, rewritten, line)
                offset = tag_start + attribute.start(group) + start
                self.edits.append((offset, offset + prefix.end(), "/"))

    handle_startendtag = handle_starttag

    def rewritten(self):
        result = self.content
        for start, end, replacement in reversed(self.edits):
            result = result[:start] + replacement + result[end:]
        return result


def local_file(site, url):
    path = unquote(urlsplit(html.unescape(url)).path)
    if "\x00" in path:
        return False
    target = (site / path.lstrip("/")).resolve()
    return target.is_relative_to(site) and target.is_file()


def run(site, write):
    summary = {"mode": "write" if write else "dry-run", "html_files_scanned": 0,
               "html_files_changed": 0, "image_urls_rewritten": 0, "missing_images": {}}
    for path in sorted(site.rglob("*.html")):
        if path.is_symlink():
            raise ValueError(f"Refusing to edit symlink: {path}")
        summary["html_files_scanned"] += 1
        original = path.read_bytes()
        if b"archive.gov.ca.gov/archive/gov40/" not in original.lower():
            continue
        content = original.decode("utf-8", errors="surrogateescape")
        page = path.relative_to(site).as_posix()

        def record(attribute, legacy, rewritten, line):
            summary["image_urls_rewritten"] += 1
            if not local_file(site, rewritten):
                entry = summary["missing_images"].setdefault(
                    rewritten, {"legacy_url": html.unescape(legacy), "references": []}
                )
                entry["references"].append({"page": page, "line": line, "attribute": attribute})

        parser = ImageRewriter(content, record)
        try:
            parser.feed(content)
            parser.close()
        except (ValueError, AssertionError) as error:
            raise ValueError(f"Could not process {page}: {error}") from error
        if not parser.edits:
            continue
        summary["html_files_changed"] += 1
        if write:
            if path.read_bytes() != original:
                raise RuntimeError(f"File changed while processing: {page}")
            path.write_bytes(parser.rewritten().encode("utf-8", errors="surrogateescape"))
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=SITE, help="Site root (default: repository _site)")
    parser.add_argument("--write", action="store_true", help="Update HTML files; default is dry-run")
    parser.add_argument("--report", type=Path, help="Write a new JSON report outside the site root")
    args = parser.parse_args()
    site = args.site.resolve(strict=True)
    if not site.is_dir():
        parser.error(f"Not a directory: {site}")
    if args.report:
        report = args.report.resolve()
        if report.is_relative_to(site):
            parser.error("Report must be outside the site root")
        if report.exists():
            parser.error(f"Report already exists: {report}")
        if not report.parent.is_dir():
            parser.error(f"Report directory does not exist: {report.parent}")
    summary = run(site, args.write)
    missing = summary["missing_images"]
    if args.report:
        with report.open("x", encoding="utf-8") as output:
            json.dump(summary, output, ensure_ascii=True, indent=2)
            output.write("\n")
    print(f"{summary['mode']}: {summary['image_urls_rewritten']} image URLs in "
          f"{summary['html_files_changed']} of {summary['html_files_scanned']} HTML files")
    print(f"Missing local image URLs: {len(missing)} "
          f"({sum(len(item['references']) for item in missing.values())} references)")
    if args.report:
        print(f"Report: {report}")
    elif missing:
        print("Use --report FILE to save the missing image details.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError) as error:
        print(f"Error: {error}", file=sys.stderr)
        sys.exit(1)
