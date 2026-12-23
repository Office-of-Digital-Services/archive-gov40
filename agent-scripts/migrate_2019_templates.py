#!/usr/bin/env python3
"""One-time extraction of editable 2019 Liquid sources from the archive."""

from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "_site"
YEAR = SITE / "2019"
PAGES = ROOT / "pages" / "2019"
INCLUDES = ROOT / "prototype-2019" / "_includes"
FRAGMENTS = INCLUDES / "2019"
SECTION_NAMES = ("head", "before-main", "after-main", "after-footer")


def tag(html, name, file):
    matches = list(re.finditer(
        rb"<" + name + rb"\b[^>]*>.*?</" + name + rb"\s*>",
        html,
        re.IGNORECASE | re.DOTALL,
    ))
    if len(matches) != 1:
        raise ValueError(f"{file}: expected one {name.decode()} tag, found {len(matches)}")
    return matches[0]


def raw(content):
    if b"{% endraw %}" in content:
        raise ValueError("Archived content contains a Liquid endraw tag; review it before extraction")
    return b"{% raw %}" + content + b"{% endraw %}"


def groups(lines, frequency):
    result = []
    current = []
    shared = None
    for line in lines:
        next_shared = frequency[line] >= 30
        if current and next_shared != shared:
            result.append((shared, current))
            current = []
        shared = next_shared
        current.append(line)
    if current:
        result.append((shared, current))
    return result


def main():
    if PAGES.exists() or FRAGMENTS.exists():
        raise FileExistsError("Refusing to overwrite existing page sources or extracted includes")

    files = sorted(YEAR.rglob("*.html"))
    if not files:
        raise ValueError(f"No archived HTML found in {YEAR}")
    templates = {
        name: (INCLUDES / f"{name}.liquid").read_bytes()
        for name in ("header", "footer")
    }
    frequencies = [Counter() for _ in SECTION_NAMES]
    pages = []
    for file in files:
        html = file.read_bytes()
        html.decode("utf-8", errors="strict")
        header, main_tag, footer = (tag(html, name, file) for name in (b"header", b"main", b"footer"))
        if not (header.end() <= main_tag.start() < main_tag.end() <= footer.start()):
            raise ValueError(f"{file}: header, main, and footer are out of order")
        relative = file.relative_to(SITE)
        root = "../" * (len(relative.parts) - 1)
        for name, match in (("header", header), ("footer", footer)):
            normalized = match.group().replace(
                f'href="{root}'.encode(), b'href="{{ root }}'
            )
            if normalized != templates[name]:
                raise ValueError(f"{file}: {name} differs from the shared template")
        sections = [
            html[:header.start()],
            html[header.end():main_tag.start()],
            html[main_tag.end():footer.start()],
            html[footer.end():],
        ]
        sections = [section.splitlines(keepends=True) for section in sections]
        for frequency, lines in zip(frequencies, sections):
            frequency.update(set(lines))
        pages.append((relative, root, main_tag.group(), sections))

    candidates = Counter()
    for _, _, _, sections in pages:
        for index, lines in enumerate(sections):
            for shared, run in groups(lines, frequencies[index]):
                content = b"".join(run)
                if shared and len(content) >= 256:
                    candidates[index, content] += 1

    fragments = {}

    def include(index, content):
        digest = sha256(content).hexdigest()[:16]
        name = f"{SECTION_NAMES[index]}-{digest}.liquid"
        previous = fragments.setdefault(name, content)
        if previous != content:
            raise ValueError(f"Fragment name collision: {name}")
        return f'{{% render "2019/{name}" %}}'.encode()

    def render_section(index, lines):
        output = []
        literal = []

        def flush():
            if literal:
                output.append(raw(b"".join(literal)))
                literal.clear()

        for shared, run in groups(lines, frequencies[index]):
            content = b"".join(run)
            if shared and len(content) >= 256 and candidates[index, content] >= 2:
                flush()
                output.append(include(index, content))
            else:
                for line in run:
                    if len(line) >= 512 and frequencies[index][line] >= 2:
                        flush()
                        output.append(include(index, line))
                    else:
                        literal.append(line)
        flush()
        return b"".join(output)

    sources = {}
    for relative, root, content, sections in pages:
        frontmatter = (
            "---\n"
            f"permalink: {json.dumps('/' + relative.as_posix(), ensure_ascii=False)}\n"
            f"root: {json.dumps(root)}\n"
            "---\n"
        ).encode()
        sources[PAGES / relative.relative_to("2019").with_suffix(".liquid")] = b"".join([
            frontmatter,
            render_section(0, sections[0]),
            b'{% render "header.liquid", root: root %}',
            render_section(1, sections[1]),
            raw(content),
            render_section(2, sections[2]),
            b'{% render "footer.liquid", root: root %}',
            render_section(3, sections[3]),
        ]).replace(b"{% endraw %}{% raw %}", b"")

    for file, content in sources.items():
        file.parent.mkdir(parents=True, exist_ok=True)
        with file.open("xb") as destination:
            destination.write(content)
    FRAGMENTS.mkdir(parents=True)
    for name, content in fragments.items():
        with (FRAGMENTS / name).open("xb") as destination:
            destination.write(raw(content))
    print(f"Extracted {len(sources)} pages and {len(fragments)} historical markup fragments.")


if __name__ == "__main__":
    main()
